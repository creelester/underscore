/**
 * The anchors Claude "suggests" and the Spotify catalogue that resolves them.
 *
 * Imported by `upstream-server.ts`, which serves both ends of that round trip, and by
 * the specs, which assert on the tracks a saved playlist lists — so neither can drift
 * from what the stack actually returns.
 *
 * Every anchor carries the label of the set it came from, and that label is what any
 * upstream state about one generation is keyed on — see `anchorScope`.
 */

import { randomUUID } from "node:crypto";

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

/** The label `REFUSED_ANCHORS` carry, and so the default scope of a catalogue refusal. */
const REFUSED_SCOPE = "Refused";

const ANCHOR_NAME = /^(?<label>.+) Ensemble (?<index>\d+)$/;

/** Which set an anchor came from and where in it it sits, read back off its own name. */
export function anchorParts(anchor: FixtureAnchor): { label: string; index: number } {
  const groups = ANCHOR_NAME.exec(anchor.artist)?.groups;
  if (!groups) throw new Error(`Not a fixture anchor: "${anchor.artist}"`);

  return { label: groups.label!, index: Number(groups.index) };
}

/**
 * A set of anchors no other test in the run can be suggested, and the key every piece of
 * upstream state about one generation hangs off: whether catalogue search refuses it,
 * what YouTube answers for it, and what YouTube was asked.
 *
 * A book is not a narrow enough scope. One fixture server serves every worker and both
 * projects run every spec, so two runs of the same test are in flight over the same book
 * at once. A spec mints a scope instead, sends it in as the typed mood
 * (`moodProfile.moodOther`, which `anchorPrompt` passes through), and the fixture's Claude
 * answers that one generation with anchors carrying it. Nothing has to be cleaned up
 * afterwards: a scope is never asked about twice.
 */
export function anchorScope(): string {
  return `Scoped-${randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

const SCOPE_IN_PROMPT = /\bScoped-[0-9a-f]{12}\b/;

/** The scope an anchor prompt carries, where a spec put one in it. */
export function scopeFromPrompt(prompt: string): string | undefined {
  return SCOPE_IN_PROMPT.exec(prompt)?.[0];
}

/** The thirty anchors `scope` is suggested — what a spec asserts a playlist lists. */
export function scopedAnchors(scope: string): FixtureAnchor[] {
  return anchorSet(scope);
}

/** The anchors the fixture answers an anchor request with: a spec's scope, else the book's. */
export function anchorsForBook(googleBooksId?: string, scope?: string): FixtureAnchor[] {
  if (scope) return scopedAnchors(scope);
  return googleBooksId === REFUSED_BOOK_ID ? REFUSED_ANCHORS : FIXTURE_ANCHORS;
}

/** Spotify's own words when the account owning the app has no Premium, as plain text. */
export const PREMIUM_REFUSAL = "Active premium subscription required for the owner of the app";

/** How many tests are asking for each scope, not whether one is — see `refuse`. */
const refusedScopes = new Map<string, number>();

/**
 * Which scopes catalogue search refuses, as the control surface in `upstream-server.ts`
 * sets it. Lives here rather than in `spotify-user.ts` because what scopes it is the
 * anchors above; a spec reads and writes it over HTTP, so the copy this module has inside
 * a Playwright worker is inert.
 *
 * Held rather than set: both projects run every spec, so two copies of the same test ask
 * for the default scope at once, and a plain flag let the first to finish clear the
 * refusal out from under a generation the second still had in flight.
 */
export const spotifyCatalogue = {
  refuse(refused: boolean, scope = REFUSED_SCOPE) {
    const held = refusedScopes.get(scope) ?? 0;
    if (refused) refusedScopes.set(scope, held + 1);
    else if (held > 1) refusedScopes.set(scope, held - 1);
    else refusedScopes.delete(scope);
  },

  refuses(anchor: FixtureAnchor) {
    return refusedScopes.has(anchorParts(anchor).label);
  },
};

/** `search()` in server/src/connectors/spotify.ts sends field filters, not free text. */
const SEARCH_QUERY = /^track:"(?<title>[^"]*)" artist:"(?<artist>[^"]*)"$/;

export function parseSearchQuery(q: string): FixtureAnchor | null {
  const groups = SEARCH_QUERY.exec(q.trim())?.groups;
  return groups ? { artist: groups.artist!, title: groups.title! } : null;
}

/**
 * `findVideoId` in server/src/connectors/youtube.ts sends `${artist} ${name}` as plain
 * words — quoting them reads as a phrase search — so one anchor arrives as its two names
 * run together, and the backreferences are what keep the pair matched.
 */
const YOUTUBE_QUERY = /^(?<label>.+) Ensemble (?<index>\d+) \k<label> Movement \k<index>$/;

export function parseYoutubeQuery(q: string): FixtureAnchor | null {
  const groups = YOUTUBE_QUERY.exec(q.trim())?.groups;
  if (!groups) return null;

  return {
    artist: `${groups.label} Ensemble ${groups.index}`,
    title: `${groups.label} Movement ${groups.index}`,
  };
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
