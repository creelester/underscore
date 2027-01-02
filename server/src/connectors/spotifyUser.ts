import { z } from "zod";
import type { AxiosResponse } from "axios";
import { spotifyPlaylistWebUrl } from "@underscore/shared";
import { env } from "../config/env";
import { ApiError } from "../lib/apiError";
import { createHttpClient } from "../lib/http";
import { refusalDetail } from "./spotifyRefusal";

/**
 * The playlist calls made on the reader's own token. Separate from `spotify.ts`, which
 * holds the app credentials that catalogue search runs on: the two never share a token,
 * and generation must keep working for a reader who has connected nothing.
 *
 * The token itself comes from `services/spotifyConnection.ts`, which owns the grant.
 */

const api = createHttpClient({
  baseURL: env.SPOTIFY_API_BASE_URL,
  name: "Spotify",
  // All three are answers we translate rather than outages: the token lapsed, Spotify is
  // refusing the app, or the reader deleted the playlist on their side.
  passThroughStatuses: [401, 403, 404],
});

const CreatedPlaylistSchema = z.object({
  id: z.string(),
  external_urls: z.object({ spotify: z.string() }).optional(),
});

export type CreatedPlaylist = { spotifyPlaylistId: string; webUrl: string };

/**
 * 401 is a lapsed token. 403 is Spotify refusing the app, not the grant: a grant short of
 * the playlist scopes already reports `linked: false` from `spotifyLinkStatus`, so the app
 * never offers export on one. Answering it with `spotifyNotLinked` told a connected reader
 * to connect, and connecting is refused for the same reason — a loop with no way out.
 */
function assertAuthorized(response: AxiosResponse) {
  if (response.status === 401) throw ApiError.spotifyTokenExpired();
  if (response.status === 403) throw ApiError.spotifyAppBlocked(refusalDetail(response.data));
}

function authorized(token: string) {
  return { headers: { Authorization: `Bearer ${token}` } };
}

export async function createSpotifyPlaylist(
  token: string,
  { name, description }: { name: string; description: string },
): Promise<CreatedPlaylist> {
  const response = await api.post(
    "/me/playlists",
    { name, description, public: false },
    authorized(token),
  );
  assertAuthorized(response);

  const parsed = CreatedPlaylistSchema.safeParse(response.data);
  if (!parsed.success) {
    throw ApiError.upstreamUnavailable("Spotify returned an unrecognized playlist", parsed.error);
  }

  return {
    spotifyPlaylistId: parsed.data.id,
    webUrl: parsed.data.external_urls?.spotify ?? spotifyPlaylistWebUrl(parsed.data.id),
  };
}

/**
 * Name and description, each sent only when given. The playlist path itself was untouched
 * by the February 2026 rename, so this is `/playlists/{id}` and not `/items`. False when
 * Spotify has no such playlist any more.
 */
export async function updateSpotifyPlaylistDetails(
  token: string,
  spotifyPlaylistId: string,
  details: { name?: string; description?: string },
): Promise<boolean> {
  const response = await api.put(`/playlists/${spotifyPlaylistId}`, details, authorized(token));
  assertAuthorized(response);
  return response.status !== 404;
}

/** `/items`, not `/tracks` — the track-shaped paths were deprecated in February 2026. */
export async function addSpotifyItems(token: string, spotifyPlaylistId: string, uris: string[]) {
  const response = await api.post(
    `/playlists/${spotifyPlaylistId}/items`,
    { uris },
    authorized(token),
  );
  assertAuthorized(response);
  if (response.status === 404) {
    throw ApiError.upstreamUnavailable("Spotify no longer has the playlist we just created");
  }
}

/** False when Spotify has no such playlist any more — the reader deleted it on their side. */
export async function replaceSpotifyItems(
  token: string,
  spotifyPlaylistId: string,
  uris: string[],
): Promise<boolean> {
  const response = await api.put(
    `/playlists/${spotifyPlaylistId}/items`,
    { uris },
    authorized(token),
  );
  assertAuthorized(response);
  return response.status !== 404;
}
