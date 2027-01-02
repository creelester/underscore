-- Written once at connect time and read nowhere: export creates through `/me/playlists`,
-- which needs no user id. Keeping it meant the connect flow had to call the Web API, and
-- Spotify refuses every Web API call while the app's owner holds no Premium.
ALTER TABLE "spotifyConnection" DROP COLUMN "spotifyUserId";
