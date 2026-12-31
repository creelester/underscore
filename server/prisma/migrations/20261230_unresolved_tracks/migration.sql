-- A track Claude named that no catalogue resolved has neither an id nor a duration.
ALTER TABLE "track" ALTER COLUMN "spotifyTrackId" DROP NOT NULL;
ALTER TABLE "track" ALTER COLUMN "durationMs" DROP NOT NULL;

ALTER TABLE "track" ADD COLUMN "youtubeVideoId" TEXT;

-- The identity of an unresolved track, so two playlists share one row. Null once
-- Spotify has resolved it: a remaster and its original share an artist and a title.
ALTER TABLE "track" ADD COLUMN "anchorKey" TEXT;
CREATE UNIQUE INDEX "track_anchorKey_key" ON "track"("anchorKey");
