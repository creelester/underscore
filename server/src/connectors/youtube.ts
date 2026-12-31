import { z } from "zod";
import { env } from "../config/env";
import { ApiError } from "../lib/apiError";
import { createHttpClient } from "../lib/http";

/**
 * Finding a track on YouTube, so a playlist no catalogue resolved still has somewhere to
 * play. An API key, not a reader's grant: nothing here acts on anyone's account.
 *
 * `search.list` sits in a quota bucket of its own — 100 calls a day for the whole
 * project, not the 10,000 units everything else draws on. That bound is why callers
 * resolve lazily and cache the result rather than resolving at generation time.
 */

const api = createHttpClient({
  baseURL: env.YOUTUBE_API_BASE_URL,
  name: "YouTube",
  // 403 is the day's searches spent, or a key that may not call this API. Both are
  // answers we translate rather than outages.
  passThroughStatuses: [403, 404],
});

/** YouTube's own id for music, which keeps a track off interviews and reaction videos. */
const MUSIC_CATEGORY_ID = "10";

const SearchResultSchema = z.object({
  items: z
    .array(z.object({ id: z.object({ videoId: z.string().optional() }).optional() }))
    .optional(),
});

const RefusalSchema = z.object({
  error: z.object({
    errors: z.array(z.object({ reason: z.string().optional() })).optional(),
  }),
});

function isQuotaSpent(data: unknown): boolean {
  const parsed = RefusalSchema.safeParse(data);
  if (!parsed.success) return false;

  return (parsed.data.error.errors ?? []).some(({ reason }) => reason === "quotaExceeded");
}

export function isYoutubeConfigured(): boolean {
  return !!env.YOUTUBE_API_KEY;
}

/**
 * The best video for one track, or null when YouTube has none. Artist and title as plain
 * words: quoting them reads as a phrase search and answers with the wrong recording.
 */
export async function findVideoId(artist: string, name: string): Promise<string | null> {
  if (!env.YOUTUBE_API_KEY) throw ApiError.upstreamUnavailable("YouTube is not configured");

  const response = await api.get("/search", {
    params: {
      part: "snippet",
      type: "video",
      videoCategoryId: MUSIC_CATEGORY_ID,
      maxResults: 1,
      q: `${artist} ${name}`,
      key: env.YOUTUBE_API_KEY,
    },
  });

  if (response.status === 403) {
    if (isQuotaSpent(response.data)) throw ApiError.youtubeQuotaSpent();
    // The key exists but may not call this API, which is ours to fix, not the reader's.
    throw ApiError.upstreamUnavailable("YouTube refused the key");
  }
  if (response.status === 404) return null;

  const parsed = SearchResultSchema.safeParse(response.data);
  if (!parsed.success) {
    throw ApiError.upstreamUnavailable("YouTube returned an unrecognized search result", parsed.error);
  }

  return parsed.data.items?.[0]?.id?.videoId ?? null;
}
