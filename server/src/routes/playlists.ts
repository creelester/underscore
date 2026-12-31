import { Router } from "express";
import {
  DEMO_PLAYLIST_LIMIT,
  ExportPlaylistResponseSchema,
  GeneratePlaylistRequestSchema,
  PlaylistSchema,
  UpdateExportRequestSchema,
  YoutubeQueueResponseSchema,
} from "@underscore/shared";
import { ApiError } from "../lib/apiError";
import { asyncHandler } from "../lib/asyncHandler";
import { isDemoUser } from "../lib/demo";
import { prisma } from "../lib/prisma";
import { perUserLimit } from "../middleware/rateLimit";
import { requireSession } from "../middleware/requireSession";
import { exportPlaylist, syncPlaylist } from "../services/playlistExporter";
import { generatePlaylist } from "../services/playlistGenerator";
import { buildYoutubeQueue } from "../services/youtubeQueue";

export const playlistsRouter = Router();

/**
 * POST /api/playlists/generate — the whole pipeline, and the only write path for a `Book`
 * row. Auto-saved; no Spotify link needed, since resolution runs on app-level credentials.
 */
playlistsRouter.post(
  "/generate",
  requireSession,
  // Two Claude calls plus up to 40 Spotify searches each; the costliest route we serve.
  perUserLimit(10),
  asyncHandler(async (req, res) => {
    const body = GeneratePlaylistRequestSchema.safeParse(req.body);
    if (!body.success) {
      throw ApiError.invalidInput(body.error.issues[0]?.message ?? "Invalid request");
    }

    // Before the pipeline, not after: every visitor shares the demo account, so an
    // unbounded shelf fills with strangers' playlists and bills a Claude call per visit.
    // A count rather than a flag, so deleting the playlist frees the slot again.
    if (isDemoUser(req.user!.email)) {
      const saved = await prisma.playlist.count({ where: { userId: req.user!.id } });
      if (saved >= DEMO_PLAYLIST_LIMIT) {
        throw ApiError.forbidden(
          "The demo keeps one playlist at a time. Delete it to score another book, or sign up for a shelf of your own.",
        );
      }
    }

    const playlist = await generatePlaylist(req.user!.id, body.data);

    res.json(PlaylistSchema.parse(playlist));
  }),
);

/**
 * POST /api/playlists/:playlistId/export — create the playlist in the reader's Spotify.
 * PUT is the same route for one already there. Neither is metered: `perUserLimit` guards
 * what costs us money, and these spend the reader's own token.
 */
playlistsRouter.post(
  "/:playlistId/export",
  requireSession,
  asyncHandler(async (req, res) => {
    const exported = await exportPlaylist(req.user!.id, req.params.playlistId);

    res.json(ExportPlaylistResponseSchema.parse(exported));
  }),
);

/**
 * PUT /api/playlists/:playlistId/export — make Spotify's copy match ours again. The body
 * carries only what changed; an empty one syncs the tracks.
 */
playlistsRouter.put(
  "/:playlistId/export",
  requireSession,
  asyncHandler(async (req, res) => {
    const update = UpdateExportRequestSchema.safeParse(req.body ?? {});
    if (!update.success) {
      throw ApiError.invalidInput(update.error.issues[0]?.message ?? "Invalid request");
    }

    const synced = await syncPlaylist(req.user!.id, req.params.playlistId, update.data);

    res.json(ExportPlaylistResponseSchema.parse(synced));
  }),
);

/**
 * POST /api/playlists/:playlistId/youtube — the playlist as a YouTube queue, resolving
 * whatever is not already cached. Metered: YouTube gives the whole project 100 searches
 * a day, so one reader must not be able to spend them all.
 */
playlistsRouter.post(
  "/:playlistId/youtube",
  requireSession,
  perUserLimit(10),
  asyncHandler(async (req, res) => {
    const queue = await buildYoutubeQueue(req.user!.id, req.params.playlistId);

    res.json(YoutubeQueueResponseSchema.parse(queue));
  }),
);
