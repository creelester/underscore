import { z } from "zod";
import type { AnchorSuggestion, Track } from "@underscore/shared";
import { env } from "../config/env";
import { ApiError, isApiError } from "../lib/apiError";
import { createHttpClient } from "../lib/http";

/**
 * App-level Spotify — client credentials, deliberately not Better Auth's Spotify
 * provider. That one governs identity and yields a *user's* token; generation has to
 * work for a reader who signed in with Google and has linked nothing, so catalog search
 * runs on the app's own credentials. The per-user token is for playback and export.
 */

const accounts = createHttpClient({
  baseURL: env.SPOTIFY_ACCOUNTS_BASE_URL,
  name: "Spotify accounts",
});

const api = createHttpClient({
  baseURL: env.SPOTIFY_API_BASE_URL,
  name: "Spotify",
  // 401 means the app token went stale, which `resolveAnchor` fixes by refreshing. 403
  // is Spotify refusing the app outright, which it reports in its own words.
  passThroughStatuses: [404, 401, 403],
});

/** Spotify answers 403 in plain text, not its usual JSON envelope. */
function refusalDetail(data: unknown): string | undefined {
  const text = typeof data === "string" ? data.trim() : undefined;
  return text && text.length <= 300 ? text : undefined;
}

/** Refresh this far before expiry, so a token cannot lapse mid-playlist. */
const EXPIRY_MARGIN_MS = 60_000;

/** Anchors resolve in parallel; enough to keep 20 searches quick, few enough to not be throttled. */
const SEARCH_CONCURRENCY = 5;

const TokenSchema = z.object({
  access_token: z.string(),
  expires_in: z.number(),
});

const SearchResultSchema = z.object({
  tracks: z
    .object({
      items: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          duration_ms: z.number(),
          artists: z.array(z.object({ name: z.string() })),
          album: z
            .object({ images: z.array(z.object({ url: z.string() })).optional() })
            .optional(),
        }),
      ),
    })
    .optional(),
});

let cachedToken: { value: string; expiresAt: number } | null = null;

async function fetchToken(): Promise<string> {
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) {
    throw ApiError.upstreamUnavailable("Spotify is not configured");
  }

  const credentials = Buffer.from(
    `${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`,
  ).toString("base64");

  const response = await accounts.post(
    "/api/token",
    new URLSearchParams({ grant_type: "client_credentials" }),
    {
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
    },
  );

  const parsed = TokenSchema.safeParse(response.data);
  if (!parsed.success) {
    throw ApiError.upstreamUnavailable("Spotify returned an unrecognized token", parsed.error);
  }

  cachedToken = {
    value: parsed.data.access_token,
    expiresAt: Date.now() + parsed.data.expires_in * 1000 - EXPIRY_MARGIN_MS,
  };
  return cachedToken.value;
}

async function accessToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt) return cachedToken.value;
  return fetchToken();
}

async function search({ artist, title }: AnchorSuggestion, token: string) {
  return api.get("/search", {
    // Field filters, not the bare words: an anchor is an artist and a title, and
    // Spotify matches those far better than it matches free text.
    params: { q: `track:"${title}" artist:"${artist}"`, type: "track", limit: 1 },
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** Null when the catalog has no match — the caller drops the anchor and carries on. */
async function resolveAnchor(anchor: AnchorSuggestion): Promise<Track | null> {
  let response = await search(anchor, await accessToken());

  // A token can be revoked before it expires. One refresh; a second 401 is credentials.
  if (response.status === 401) {
    cachedToken = null;
    response = await search(anchor, await accessToken());
    if (response.status === 401) {
      throw ApiError.upstreamUnavailable("Spotify rejected the app credentials");
    }
  }
  // Not a miss: the app is refused, so every other anchor would answer the same.
  if (response.status === 403) {
    throw ApiError.spotifyAppBlocked(refusalDetail(response.data));
  }
  if (response.status === 404) return null;

  const parsed = SearchResultSchema.safeParse(response.data);
  if (!parsed.success) {
    throw ApiError.upstreamUnavailable("Spotify returned an unrecognized search result", parsed.error);
  }

  const item = parsed.data.tracks?.items[0];
  if (!item) return null;

  return {
    spotifyTrackId: item.id,
    name: item.name,
    artist: item.artists.map((a) => a.name).join(", "),
    albumArtUrl: item.album?.images?.[0]?.url ?? null,
    durationMs: item.duration_ms,
    youtubeVideoId: null,
  };
}

/** `catalogueBlocked` is Spotify refusing the app, which no anchor and no retry clears. */
export type AnchorResolution = { tracks: Track[]; catalogueBlocked: boolean };

/**
 * Resolved tracks in anchor order, misses dropped. Deduplicated by track id: Claude
 * repeats itself across 20 suggestions, and two anchors can resolve to one recording.
 *
 * A refusal ends the run rather than propagating: the caller ships Claude's list
 * unresolved instead, which is a playlist a reader can still read and play elsewhere.
 */
export async function resolveAnchors(anchors: AnchorSuggestion[]): Promise<AnchorResolution> {
  const resolved: Track[] = [];
  let catalogueBlocked = false;

  for (let start = 0; start < anchors.length && !catalogueBlocked; start += SEARCH_CONCURRENCY) {
    const batch = anchors.slice(start, start + SEARCH_CONCURRENCY);
    // Settled, not all: a refusal mid-batch must not discard what resolved beside it.
    for (const outcome of await Promise.allSettled(batch.map(resolveAnchor))) {
      if (outcome.status === "rejected") {
        if (!isApiError(outcome.reason) || outcome.reason.code !== "SPOTIFY_APP_BLOCKED") {
          throw outcome.reason;
        }
        catalogueBlocked = true;
      } else if (outcome.value) {
        resolved.push(outcome.value);
      }
    }
  }

  const seen = new Set<string>();
  const tracks = resolved.filter((track) => {
    const id = track.spotifyTrackId;
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });

  return { tracks, catalogueBlocked };
}
