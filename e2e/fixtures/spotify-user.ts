import { randomUUID } from "node:crypto";

/**
 * The state behind user-level Spotify: the playlists the export routes put in "the
 * reader's account", and the tokens a spec has made Spotify refuse.
 *
 * Kept out of `upstream-server.ts` so the type is importable by a spec without starting
 * a second fixture server — the spec reads these records back off the `/e2e/spotify/*`
 * control endpoints, so the two cannot drift.
 *
 * Everything is keyed by the bearer token the request arrived on. Each spec seeds a token
 * of its own, so parallel workers never see each other's playlists and "was a second one
 * created?" stays answerable per test.
 */

export type FixtureSpotifyPlaylist = {
  id: string;
  name: string;
  description: string;
  /** Proves the export travelled on the reader's token, not the app's client-credentials one. */
  token: string;
  /** Spotify's own link. A spec compares the export response to this rather than rebuilding it. */
  webUrl: string;
  uris: string[];
  /** `POST /items` calls: one per create. A second one means the tracks were appended twice. */
  appends: number;
  /** `PUT /items` calls. */
  replaces: number;
  /** `PUT /playlists/{id}` calls. Zero beside a changed name means nothing renamed it. */
  details: number;
};

const playlists = new Map<string, FixtureSpotifyPlaylist>();
const revoked = new Map<string, number>();
let created = 0;

export const readerSpotify = {
  create(token: string, { name = "", description = "" }: { name?: string; description?: string }) {
    created += 1;
    const id = `e2e-spotify-playlist-${created}`;
    const playlist: FixtureSpotifyPlaylist = {
      id,
      name,
      description,
      token,
      // The `si` marker is what lets a spec prove the export response carries Spotify's
      // own link rather than `playlistWebUrl()`'s locally derived fallback.
      webUrl: `https://open.spotify.com/playlist/${id}?si=e2e-fixture`,
      uris: [],
      appends: 0,
      replaces: 0,
      details: 0,
    };
    playlists.set(id, playlist);
    return playlist;
  },

  find(id: string) {
    return playlists.get(id);
  },

  /** Stands in for the reader deleting it in Spotify; the next sync then 404s. */
  forget(id: string) {
    return playlists.delete(id);
  },

  forToken(token: string) {
    return [...playlists.values()].filter((playlist) => playlist.token === token);
  },

  revoke(token: string, status: number) {
    revoked.set(token, status);
  },

  /** 401 for a lapsed token, 403 for Spotify refusing the app on that reader's calls. */
  revokedStatus(token: string) {
    return revoked.get(token);
  },
};

/**
 * A grant every Web API call is refused on — what Spotify answers while the account that
 * owns the app holds no Premium. A spec asks for one by putting this on the consent URL.
 *
 * The refusal rides the grant rather than a flag on the fixture server: one process
 * serves every worker, so a flag would also refuse whichever connect was in flight
 * beside the spec that set it.
 */
export const REFUSE_WEB_API_PARAM = "e2e_refuse_web_api";

/** Survives the code→token exchange, which is how `/me` and `/me/playlists` see it. */
const REFUSED_GRANT = "web-api-refused";

/** The code the consent screen mints, marked where the spec asked to be refused. */
export function consentCode(refuseWebApi: boolean): string {
  return `fixture-code-${refuseWebApi ? `${REFUSED_GRANT}-` : ""}${randomUUID()}`;
}

export function refusesWebApi(token: string): boolean {
  return token.includes(REFUSED_GRANT);
}

/** What `GET /me` serves as the reader's picture, and what the connector should store. */
export const FIXTURE_SPOTIFY_AVATAR_URL = "https://i.scdn.co/image/e2e-fixture-avatar-640";

/** Narrowest first, so pinning the avatar above proves the widest was the one picked. */
export const FIXTURE_SPOTIFY_IMAGES = [
  { url: "https://i.scdn.co/image/e2e-fixture-avatar-64", width: 64 },
  { url: FIXTURE_SPOTIFY_AVATAR_URL, width: 640 },
];
