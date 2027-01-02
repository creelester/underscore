import { anchorParts, type FixtureAnchor } from "./tracks";

/**
 * What the fixture's YouTube answers a `search.list` call with, and what it was asked.
 *
 * Both are keyed by the anchor scope the query names (`anchorScope` in `tracks.ts`), so a
 * spec that has the day's searches spent is invisible to the one resolving a queue beside
 * it — one fixture server serves every worker, and both projects run every spec.
 *
 * Kept out of `upstream-server.ts` so a spec can import the type and the video id without
 * starting a second fixture server; the state itself is read back over `/e2e/youtube/*`,
 * so the two cannot drift.
 */

/** A video for every track, none for any of them, or the day's 100 searches spent. */
export type YoutubeAnswer = "found" | "none" | "quota-spent";

const answers = new Map<string, YoutubeAnswer>();
const searches = new Map<string, string[]>();

export const fixtureYoutube = {
  answerWith(scope: string, answer: YoutubeAnswer) {
    answers.set(scope, answer);
  },

  /** `found` for a scope no spec has said anything about, which is most of them. */
  answerFor(scope?: string): YoutubeAnswer {
    return (scope ? answers.get(scope) : undefined) ?? "found";
  },

  /** Every query asked under `scope`, in order — one per track that was not cached. */
  record(scope: string, query: string) {
    searches.set(scope, [...(searches.get(scope) ?? []), query]);
  },

  searchesFor(scope: string): string[] {
    return searches.get(scope) ?? [];
  },
};

/**
 * The video a track resolves to. Derived from the anchor rather than invented, so a spec
 * builds the queue URL it expects out of the same function the fixture answers with.
 */
export function fixtureVideoId(anchor: FixtureAnchor): string {
  const { label, index } = anchorParts(anchor);

  return `${label.toLowerCase().replace(/[^a-z0-9]/g, "")}-${index}`;
}

/**
 * Google's own shape for a spent quota: a 403 whose `errors[].reason` is `quotaExceeded`,
 * which is the only thing that tells it from a key refused the API.
 */
export const QUOTA_SPENT = {
  error: {
    code: 403,
    message: "The request cannot be completed because you have exceeded your quota.",
    errors: [
      {
        message: "The request cannot be completed because you have exceeded your quota.",
        domain: "youtube.quota",
        reason: "quotaExceeded",
      },
    ],
  },
};
