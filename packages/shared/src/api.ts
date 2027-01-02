import { z } from "zod";
import { BookCandidateSchema, BookDetailSchema } from "./book";
import { PlaylistSchema } from "./playlist";
import { MAX_GENRES } from "./book";
import { GENRES, MoodProfileSchema } from "./moodProfile";
import { ReadingContextSchema } from "./readingContext";

/** A page of the bookshelf. The app asks for the maximum; it has no paging affordance yet. */
export const DEFAULT_BOOKSHELF_LIMIT = 20;
export const MAX_BOOKSHELF_LIMIT = 50;

/** A title and an author, not a paragraph — it becomes a Google Books query string. */
export const MAX_SEARCH_QUERY_LENGTH = 200;

export const BookSearchQuerySchema = z.object({
  q: z.string().trim().min(1, "A search term is required").max(MAX_SEARCH_QUERY_LENGTH),
});
export type BookSearchQuery = z.infer<typeof BookSearchQuerySchema>;

export const BookSearchResponseSchema = z.object({
  results: z.array(BookCandidateSchema),
});
export type BookSearchResponse = z.infer<typeof BookSearchResponseSchema>;

/**
 * A single volume, unpersisted like search — book detail has to be reachable by deep
 * link and after a reload, with no search result in memory.
 */
export const BookDetailResponseSchema = z.object({
  book: BookDetailSchema,
});
export type BookDetailResponse = z.infer<typeof BookDetailResponseSchema>;

/** A phrase, not a paragraph: it becomes a book row's title or its author line. */
export const MAX_MANUAL_BOOK_FIELD_LENGTH = 120;

/**
 * Everything one emoji can take once ZWJ sequences and skin-tone modifiers are counted —
 * which is why this is not 1. `Extended_Pictographic` is what keeps the field from
 * becoming a second title.
 */
export const MAX_COVER_EMOJI_LENGTH = 16;

const manualBookFieldSchema = z
  .string()
  .trim()
  .max(MAX_MANUAL_BOOK_FIELD_LENGTH)
  .optional();

/**
 * The book the reader described themselves, when the catalogue has nothing. Everything but
 * the genre is optional — the title falls back to `Untitled book`, and the genre is what
 * keeps `MoodProfile.genre` non-empty so every screen reading `genre[0]` still resolves.
 */
export const ManualBookSchema = z.object({
  title: manualBookFieldSchema,
  author: manualBookFieldSchema,
  genre: z.array(z.enum(GENRES)).min(1).max(MAX_GENRES),
  coverEmoji: z
    .string()
    .trim()
    .max(MAX_COVER_EMOJI_LENGTH)
    .regex(/\p{Extended_Pictographic}/u, "Cover must be an emoji")
    .optional(),
});
export type ManualBook = z.infer<typeof ManualBookSchema>;

/**
 * Only a Google volume reaches the Mood Engine. The by-hand path states its own mood, so
 * there is nothing here to analyse and nothing ever called this with a genre.
 */
export const MoodProfileRequestSchema = z.object({
  googleBooksId: z.string(),
});
export type MoodProfileRequest = z.infer<typeof MoodProfileRequestSchema>;

export const MoodProfileResponseSchema = z.object({
  profile: MoodProfileSchema,
});
export type MoodProfileResponse = z.infer<typeof MoodProfileResponseSchema>;

export const GeneratePlaylistRequestSchema = z
  .object({
    /**
     * A volume id, not an internal one: search persists nothing, so it is all a new book
     * has. The server re-fetches it, so book metadata is never client-supplied.
     */
    googleBooksId: z.string().optional(),
    /** The reader's own description of a book the catalogue could not find. */
    manualBook: ManualBookSchema.optional(),
    /** A book this reader already scored, re-scored in place on its stored metadata. */
    bookId: z.string().optional(),
    /**
     * The profile the user was shown, corrections included. Omitted, the server runs
     * the Mood Engine itself — sent, it is used verbatim, so a corrected mood reaches
     * the Playlist Builder instead of a second, possibly different, read of the book.
     */
    moodProfile: MoodProfileSchema.optional(),
    /**
     * The mood screen's fine-tune answers. Generation only: the screen collects them
     * below Claude's read, so they are never in hand early enough to inform it.
     */
    readingContext: ReadingContextSchema.optional(),
  })
  .refine(
    (data) => [data.googleBooksId, data.manualBook, data.bookId].filter(Boolean).length === 1,
    { message: "Exactly one of googleBooksId, manualBook or bookId must be set" },
  )
  // There is no volume to run the Mood Engine on: the mood screen always sends the read.
  .refine((data) => !data.bookId || !!data.moodProfile, {
    message: "A re-score needs a moodProfile",
  });
export type GeneratePlaylistRequest = z.infer<typeof GeneratePlaylistRequestSchema>;

/** Coerced, not piped: `limit` arrives as a query string. */
export const BookshelfQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(MAX_BOOKSHELF_LIMIT).default(DEFAULT_BOOKSHELF_LIMIT),
});
export type BookshelfQuery = z.infer<typeof BookshelfQuerySchema>;

export const BookshelfResponseSchema = z.object({
  playlists: z.array(PlaylistSchema),
  nextCursor: z.string().nullable(),
});
export type BookshelfResponse = z.infer<typeof BookshelfResponseSchema>;

/**
 * The user-level scope the connector needs, and the whole of it: creating a private
 * playlist, filling it, renaming it and unfollowing it all sit behind this one. Shared
 * because the app asks for it at link time and the server checks for it afterwards.
 */
export const SPOTIFY_PLAYLIST_SCOPES = ["playlist-modify-private"] as const;

/** Whether the splash offers `Try the demo` — false wherever the account is unconfigured. */
export const DemoAvailabilityResponseSchema = z.object({
  available: z.boolean(),
});
export type DemoAvailabilityResponse = z.infer<typeof DemoAvailabilityResponseSchema>;

/**
 * Native only. The browser gets the session as an HttpOnly cookie it never reads; native
 * has no cookie jar, so the same cookie comes back in the body for the app to store.
 */
export const DemoSessionResponseSchema = z.object({
  cookie: z.string(),
});
export type DemoSessionResponse = z.infer<typeof DemoSessionResponseSchema>;

/**
 * The demo account is shared by every visitor, so its shelf is capped. Here rather than on
 * the server because the app disables scoring at this count, and a cap the two disagree on
 * reads as a bug either way: refused after the flow, or offered when it cannot run.
 */
export const DEMO_PLAYLIST_LIMIT = 1;

/**
 * The signed-in reader. `isDemo` is the server's answer, not the app's: the demo address is
 * a server-side credential, and anything the Expo bundle can reach is public.
 */
export const MeResponseSchema = z.object({
  user: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    emailVerified: z.boolean(),
  }),
  isDemo: z.boolean(),
  // What this deployment can do, not what this reader may do: the YouTube queue needs a
  // key the environment may not carry, and a button that cannot work is worse than none.
  youtubeQueue: z.boolean(),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;

export const MusicConnectorStatusResponseSchema = z.object({
  linked: z.boolean(),
  provider: z.literal("spotify"),
  avatarUrl: z.string().nullable(),
});
export type MusicConnectorStatusResponse = z.infer<typeof MusicConnectorStatusResponseSchema>;

export const ExportPlaylistResponseSchema = z.object({
  spotifyPlaylistId: z.string(),
  webUrl: z.string(),
  deepLinkUri: z.string(),
});
export type ExportPlaylistResponse = z.infer<typeof ExportPlaylistResponseSchema>;

/**
 * What a sync should change. Every field is optional: a caller passes what moved and
 * nothing else, so a rename leaves the tracks where the reader dragged them. An empty
 * body means the tracks, which is what a sync meant before there was a body at all.
 */
export const UpdateExportRequestSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(300).optional(),
  tracks: z.boolean().optional(),
});
export type UpdateExportRequest = z.infer<typeof UpdateExportRequestSchema>;

/**
 * A queue built from a playlist. `resolved` and `total` differ when YouTube had no match
 * for a track, which the app says rather than letting a short queue look like a bug.
 */
export const YoutubeQueueResponseSchema = z.object({
  url: z.string(),
  resolved: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
});
export type YoutubeQueueResponse = z.infer<typeof YoutubeQueueResponseSchema>;
