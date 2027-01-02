import { z } from "zod";
import { BookSchema } from "./book";
import { MoodProfileSchema, PACING_LABELS, type MoodProfile } from "./moodProfile";

/**
 * `spotifyTrackId`, `durationMs` and `youtubeVideoId` are null together on a track
 * Claude named that no catalogue resolved — nullable rather than optional because
 * Prisma reads them back as null, like `albumArtUrl`.
 */
export const TrackSchema = z.object({
  spotifyTrackId: z.string().nullable(),
  name: z.string(),
  artist: z.string(),
  albumArtUrl: z.string().nullable(),
  durationMs: z.number().int().positive().nullable(),
  youtubeVideoId: z.string().nullable(),
});

/** `artist|name`, lowercased: the identity of a track no catalogue has given an id to. */
export function anchorKey(artist: string, name: string): string {
  return `${artist.trim()}|${name.trim()}`.toLowerCase();
}
export type Track = z.infer<typeof TrackSchema>;

export const PlaylistTrackSchema = z.object({
  track: TrackSchema,
  position: z.number().int().nonnegative(),
  isAnchor: z.boolean(),
});
export type PlaylistTrack = z.infer<typeof PlaylistTrackSchema>;

/** A title is a label, not prose — and it has one line of a library row to fit in. */
export const MAX_PLAYLIST_NAME_LENGTH = 60;

/**
 * Claude names a playlist as it builds one. This is the fallback for the generation
 * that came back without a title, and for the manual-genre path, which has no book to
 * take an image from.
 */
export function defaultPlaylistName(profile: MoodProfile): string {
  const pacing = PACING_LABELS[profile.pacing];
  const mood = profile.mood[0];
  if (!mood) return pacing;

  return `${mood[0].toUpperCase()}${mood.slice(1)} ${pacing.toLowerCase()}`;
}

// Spotify's URI and link shapes. Here rather than in the connector because the server
// writes them on export and the app reads them back off a `spotifyPlaylistId` alone.

export function spotifyTrackUri(spotifyTrackId: string): string {
  return `spotify:track:${spotifyTrackId}`;
}

export function spotifyPlaylistDeepLink(spotifyPlaylistId: string): string {
  return `spotify:playlist:${spotifyPlaylistId}`;
}

export function spotifyPlaylistWebUrl(spotifyPlaylistId: string): string {
  return `https://open.spotify.com/playlist/${spotifyPlaylistId}`;
}

/**
 * A YouTube search for one track. A search rather than a video id because resolving one
 * costs a `search.list` call, and YouTube allows the whole project 100 a day — this
 * costs nothing, never runs out, and needs no key.
 */
export function youtubeSearchUrl(artist: string, name: string): string {
  const query = encodeURIComponent(`${artist} ${name}`);
  return `https://www.youtube.com/results?search_query=${query}`;
}

/** What one `watch_videos` URL will carry. A playlist is ~20, so it is never reached. */
export const YOUTUBE_QUEUE_LIMIT = 50;

/**
 * A YouTube queue of resolved videos, played in order, carrying the playlist's own name.
 * Saved to no library and not editable — rebuilding the URL is the only way to change it
 * — but it needs no account on either side, which is what makes it reachable for every
 * reader.
 *
 * `title` is undocumented and verified by hand: without it YouTube calls the queue
 * "Untitled List". Should it ever stop being honoured, the queue still plays.
 */
export function youtubeQueueUrl(videoIds: string[], title?: string): string {
  const ids = videoIds.slice(0, YOUTUBE_QUEUE_LIMIT).join(",");
  const named = title ? `&title=${encodeURIComponent(title)}` : "";
  return `https://www.youtube.com/watch_videos?video_ids=${ids}${named}`;
}

export const PlaylistSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(1).max(MAX_PLAYLIST_NAME_LENGTH),
  book: BookSchema,
  moodProfile: MoodProfileSchema,
  tracks: z.array(PlaylistTrackSchema),
  totalRuntimeMs: z.number().int().nonnegative(),
  isTooShort: z.boolean(),
  spotifyPlaylistId: z.string().nullable(),
  createdAt: z.string(),
});
export type Playlist = z.infer<typeof PlaylistSchema>;

/**
 * A playlist Claude named but no catalogue confirmed: it has tracks and not one of them
 * resolved. Derived rather than stored — the tracks already say it, and a column saying
 * it too could disagree with them.
 */
export function isUnresolved(playlist: Playlist): boolean {
  return (
    playlist.tracks.length > 0 &&
    playlist.tracks.every(({ track }) => !track.spotifyTrackId)
  );
}
