/**
 * The anchors Claude "suggests" and the Spotify catalogue that resolves them.
 *
 * Imported by `upstream-server.ts`, which serves both ends of that round trip, and by
 * the specs, which assert on the tracks a saved playlist lists — so neither can drift
 * from what the stack actually returns.
 */

/** `ANCHOR_COUNT` in server/src/connectors/prompts.ts — what the prompt asks for. */
export const ANCHOR_COUNT = 30;

export type FixtureAnchor = { artist: string; title: string };

/** Invented names, like the book titles: a live Spotify would resolve none of them. */
function anchorSet(label: string): FixtureAnchor[] {
  return Array.from({ length: ANCHOR_COUNT }, (_, index) => ({
    artist: `${label} Ensemble ${index + 1}`,
    title: `${label} Movement ${index + 1}`,
  }));
}

export const FIXTURE_ANCHORS = anchorSet("Fixture");

/**
 * The book whose catalogue lookups a spec can have Spotify refuse, and the anchors the
 * fixture's Claude suggests for it alone.
 *
 * Its own set because the refusal is matched on these names. The fixture server is one
 * process shared by every worker, so a refusal keyed on nothing would 403 whichever
 * other generation happened to be in flight beside the spec that asked for it.
 */
export const REFUSED_BOOK_ID = "e2e-cinder";
export const REFUSED_ANCHORS = anchorSet("Refused");

/** The anchors the fixture answers an anchor request about `googleBooksId` with. */
export function anchorsForBook(googleBooksId?: string): FixtureAnchor[] {
  return googleBooksId === REFUSED_BOOK_ID ? REFUSED_ANCHORS : FIXTURE_ANCHORS;
}

/** Spotify's own words when the account owning the app has no Premium, as plain text. */
export const PREMIUM_REFUSAL = "Active premium subscription required for the owner of the app";

const refusedKeys = new Set(REFUSED_ANCHORS.map(({ artist, title }) => `${artist}|${title}`));

let refusesCatalogue = false;

/**
 * Whether catalogue search refuses `REFUSED_BOOK_ID`'s anchors, as the control surface in
 * `upstream-server.ts` sets it. Lives here rather than in `spotify-user.ts` because what
 * scopes it is the anchors above; a spec reads and writes it over HTTP, so the copy this
 * module has inside a Playwright worker is inert.
 */
export const spotifyCatalogue = {
  refuse(refused: boolean) {
    refusesCatalogue = refused;
  },

  refuses({ artist, title }: FixtureAnchor) {
    return refusesCatalogue && refusedKeys.has(`${artist}|${title}`);
  },
};

/** `search()` in server/src/connectors/spotify.ts sends field filters, not free text. */
const SEARCH_QUERY = /^track:"(?<title>[^"]*)" artist:"(?<artist>[^"]*)"$/;

export function parseSearchQuery(q: string): FixtureAnchor | null {
  const groups = SEARCH_QUERY.exec(q.trim())?.groups;
  return groups ? { artist: groups.artist!, title: groups.title! } : null;
}

/** Distinct per anchor, so `resolveAnchors`' dedupe keeps all thirty. */
function trackId({ artist, title }: FixtureAnchor): string {
  return `e2e-${`${artist} ${title}`.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

/** Only the fields server/src/connectors/spotify.ts reads. */
export function toSpotifyTrack(anchor: FixtureAnchor) {
  return {
    id: trackId(anchor),
    name: anchor.title,
    duration_ms: 180_000,
    artists: [{ name: anchor.artist }],
    // No images: album art would be one more thing for the browser to fetch, and
    // `albumArtUrl` is nullable precisely because Spotify omits it.
    album: { images: [] },
  };
}
