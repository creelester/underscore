import { anchorKey, youtubeQueueUrl, type Track, type YoutubeQueueResponse } from "@underscore/shared";
import { findVideoId } from "../connectors/youtube";
import { prisma } from "../lib/prisma";
import { getPlaylist } from "./bookshelf";

/**
 * A playlist as a YouTube queue. Resolution happens here rather than at generation time
 * because `search.list` allows the whole project 100 calls a day: a reader who never
 * asks for the queue should not spend any, and one who asks twice should spend them once.
 *
 * Hits are written to `Track.youtubeVideoId`, which is shared across playlists — Claude
 * reaches for the same canon book after book, so the cache pays for itself quickly.
 */

/** Enough to keep twenty lookups quick, few enough not to be throttled. */
const SEARCH_CONCURRENCY = 5;

/** What identifies the row behind an API track: its catalogue id, else what Claude named. */
function trackWhere(track: Track) {
  return track.spotifyTrackId
    ? { spotifyTrackId: track.spotifyTrackId }
    : { anchorKey: anchorKey(track.artist, track.name) };
}

async function resolveAndCache(track: Track): Promise<string | null> {
  const videoId = await findVideoId(track.artist, track.name);
  if (!videoId) return null;

  // `updateMany`, so a row deleted between the read and here is a no-op rather than a throw.
  await prisma.track.updateMany({ where: trackWhere(track), data: { youtubeVideoId: videoId } });
  return videoId;
}

export async function buildYoutubeQueue(
  userId: string,
  playlistId: string,
): Promise<YoutubeQueueResponse> {
  const playlist = await getPlaylist(userId, playlistId);
  const tracks = playlist.tracks.map(({ track }) => track);

  const videoIds: (string | null)[] = [];
  for (let start = 0; start < tracks.length; start += SEARCH_CONCURRENCY) {
    const batch = tracks.slice(start, start + SEARCH_CONCURRENCY);
    videoIds.push(
      ...(await Promise.all(
        batch.map((track) => track.youtubeVideoId ?? resolveAndCache(track)),
      )),
    );
  }

  const resolved = videoIds.filter((id): id is string => !!id);

  return {
    url: youtubeQueueUrl(resolved, playlist.name),
    resolved: resolved.length,
    total: tracks.length,
  };
}
