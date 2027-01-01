import { expect, request, test as base, type Page } from "@playwright/test";
import { PlaylistSchema, isUnresolved, youtubeQueueUrl, type Playlist } from "@underscore/shared";

import { E2E_UPSTREAM_URL } from "../playwright.config";
import { fixtureBook } from "./fixtures/catalog";
import { ANCHOR_COUNT, REFUSED_BOOK_ID, anchorScope, scopedAnchors } from "./fixtures/tracks";
import { fixtureVideoId, type YoutubeAnswer } from "./fixtures/youtube";
import {
  GENERATE_TIMEOUT_MS,
  createShelf,
  expectedPlaylistName,
  logIn,
  signUpOverApi,
  type Account,
  type SavedPlaylist,
} from "./helpers";

/**
 * Playing a playlist as a YouTube queue — `POST /api/playlists/:id/youtube` behind the
 * screen's `Listen on YouTube`.
 *
 * The queue is what a playlist Spotify never resolved has instead of Save and Play: a
 * `watch_videos` URL, which needs no account on either side. So every test here scores a
 * playlist with catalogue search refused, as `spotify-refusal.spec.ts` does, and then
 * presses the button that refusal leaves behind. A playlist that *did* resolve has the
 * same action in the `•••` sheet, which is the last test.
 *
 * `window.open` is stubbed rather than followed: the queue opens in a new tab on web, and
 * what is worth asserting is the URL the app built, not YouTube answering it. The stub
 * records it instead.
 *
 * Each test mints an anchor scope of its own (`anchorScope`), sends it in as the typed
 * mood and so gets thirty anchors nothing else in the run shares. That is what makes "the
 * day's searches are spent" and "nothing was searched twice" assertable at all: one
 * fixture server serves every worker, both projects run this file, and the resolved video
 * ids are cached on `Track` rows shared across accounts.
 */

/** Any book will do — the scope, not the book, is what the refusal follows. */
const BOOK = fixtureBook(REFUSED_BOOK_ID);

/** For the one test that needs a playlist Spotify did resolve. */
const RESOLVED_BOOK = fixtureBook("e2e-ash");

/**
 * Copy, for want of a `testID` on either the button or the toast. `Listen on YouTube` is
 * app/src/components/playlist-view.tsx and its actions sheet; the two messages are the
 * server's `YOUTUBE_QUOTA_SPENT` (server/src/lib/apiError.ts) and the view's own fallback.
 */
const COPY = {
  listenOnYoutube: "Listen on YouTube",
  quotaSpent: "YouTube has answered all it will today. Each track still links out to a search.",
  nothingFound: "YouTube had none of these. Each track still links out to a search.",
} as const;

/** The fixture server's YouTube: what it answers for a scope, and what it was asked. */
type Upstream = {
  /** Makes catalogue search 403 this scope's anchors, so the generation ships unresolved. */
  refuseCatalogue(scope: string): Promise<void>;
  answerWith(scope: string, answer: YoutubeAnswer): Promise<void>;
  /** Every `search.list` query asked under `scope`, in order. */
  searches(scope: string): Promise<string[]>;
};

/** A playlist no catalogue resolved, the account that owns it, and its anchor scope. */
type Unresolved = { account: Account; saved: SavedPlaylist; scope: string };

const test = base.extend<{ upstream: Upstream; opened: string[] }>({
  upstream: async ({}, use) => {
    const api = await request.newContext({ baseURL: E2E_UPSTREAM_URL });
    const post = async (path: string, data: unknown) => {
      const response = await api.post(path, { data });
      expect(response.status()).toBe(200);
    };

    // Nothing to undo in teardown: every scope a test sets is one only it ever asks about.
    await use({
      refuseCatalogue: (scope) => post("/e2e/spotify/refuse-catalogue", { refused: true, scope }),
      answerWith: (scope, answer) => post("/e2e/youtube/answer", { scope, answer }),
      searches: async (scope) => {
        const response = await api.get("/e2e/youtube/searches", { params: { scope } });
        expect(response.status()).toBe(200);
        return ((await response.json()) as { queries: string[] }).queries;
      },
    });

    await api.dispose();
  },

  /**
   * The URLs the app handed to `window.open`, newest last. Installed before the test body
   * navigates, so the stub is in place on every document the run loads.
   */
  opened: async ({ page }, use) => {
    const opened: string[] = [];

    await page.exposeFunction("e2eRecordOpen", (url: string) => {
      opened.push(url);
    });
    await page.addInitScript(() => {
      window.open = (url) => {
        void (window as unknown as { e2eRecordOpen(url: string): Promise<void> }).e2eRecordOpen(
          String(url),
        );
        return null;
      };
    });

    await use(opened);
  },
});

// A generation apiece, plus a sign-in: the same budget the export and delete specs take.
test.describe.configure({ timeout: 90_000 });

/**
 * An account holding one playlist Spotify refused to resolve, scored over HTTP.
 *
 * Through the API rather than the UI — that path is `spotify-refusal.spec.ts`'s subject,
 * and this spec starts where it ends. The scope rides in as `moodProfile.moodOther`,
 * which `anchorPrompt` passes to Claude, so the fixture answers this generation with
 * anchors only this test will ever ask about.
 */
async function scoreUnresolved(upstream: Upstream, label: string): Promise<Unresolved> {
  const scope = anchorScope();
  await upstream.refuseCatalogue(scope);

  const { account, api } = await signUpOverApi(label);
  try {
    const response = await api.post("/api/playlists/generate", {
      data: {
        googleBooksId: BOOK.googleBooksId,
        moodProfile: { ...BOOK.analysis, moodOther: scope },
      },
      timeout: GENERATE_TIMEOUT_MS,
    });
    if (!response.ok()) {
      throw new Error(`Scoring "${BOOK.title}" failed: ${await response.text()}`);
    }

    const playlist: Playlist = PlaylistSchema.parse(await response.json());
    // The refusal is the premise: a playlist that resolved would offer Save and Play
    // instead, and every assertion below would be about the wrong screen.
    expect(isUnresolved(playlist)).toBe(true);

    return { account, saved: { id: playlist.id, book: BOOK }, scope };
  } finally {
    await api.dispose();
  }
}

/**
 * Opens a saved playlist by pressing its library row. A dynamic route has no page of its
 * own in the static export, so `/playlist/<id>` is only reachable this way.
 */
async function openFromLibrary(page: Page, saved: SavedPlaylist) {
  await page.getByRole("button", { name: expectedPlaylistName(saved.book) }).click();
  await expect(page).toHaveURL(new RegExp(`/playlist/${saved.id}$`));
}

const queueButton = (page: Page) => page.getByRole("button", { name: COPY.listenOnYoutube });

/**
 * What the queue URL should be: every anchor's video, in the playlist's own order, under
 * the playlist's own name — `&title=` is what keeps YouTube from calling it "Untitled
 * List".
 */
const expectedQueue = (scope: string, saved: SavedPlaylist) =>
  youtubeQueueUrl(scopedAnchors(scope).map(fixtureVideoId), expectedPlaylistName(saved.book));

test("opens the whole list as a queue, in the order the playlist lists it", async ({
  page,
  upstream,
  opened,
}) => {
  const { account, saved, scope } = await scoreUnresolved(upstream, "youtube-queue");
  await logIn(page, account);
  await openFromLibrary(page, saved);

  await queueButton(page).click();

  // The ids the fixture answered with, comma-separated behind `watch_videos` — built here
  // from the same function the fixture resolves with, so neither side is written down.
  await expect.poll(() => opened).toEqual([expectedQueue(scope, saved)]);
  // A new tab, so the reader keeps the playlist behind it.
  await expect(page).toHaveURL(new RegExp(`/playlist/${saved.id}$`));
});

test("resolves each track once, and builds the second queue from the cache", async ({
  page,
  upstream,
  opened,
}) => {
  const { account, saved, scope } = await scoreUnresolved(upstream, "youtube-cache");
  await logIn(page, account);
  await openFromLibrary(page, saved);

  await queueButton(page).click();
  await expect.poll(() => opened).toEqual([expectedQueue(scope, saved)]);

  // One search per track and no more: `search.list` allows the whole project 100 a day.
  const firstPass = await upstream.searches(scope);
  expect(firstPass).toHaveLength(ANCHOR_COUNT);

  await queueButton(page).click();

  // The same queue a second time, off `Track.youtubeVideoId` — YouTube was not asked again.
  await expect.poll(() => opened).toEqual([expectedQueue(scope, saved), expectedQueue(scope, saved)]);
  expect(await upstream.searches(scope)).toEqual(firstPass);
});

test("says the day's searches are spent and stays on the playlist", async ({
  page,
  upstream,
  opened,
}) => {
  const { account, saved, scope } = await scoreUnresolved(upstream, "youtube-quota");
  await upstream.answerWith(scope, "quota-spent");
  await logIn(page, account);
  await openFromLibrary(page, saved);

  await queueButton(page).click();

  await expect(page.getByRole("status")).toHaveText(COPY.quotaSpent);
  await expect(page).toHaveURL(new RegExp(`/playlist/${saved.id}$`));
  expect(opened).toEqual([]);
});

test("points at the per-track search link when YouTube has none of them", async ({
  page,
  upstream,
  opened,
}) => {
  const { account, saved, scope } = await scoreUnresolved(upstream, "youtube-none");
  await upstream.answerWith(scope, "none");
  await logIn(page, account);
  await openFromLibrary(page, saved);

  await queueButton(page).click();

  // Nothing to queue, so no tab opens: a `watch_videos` URL with no ids plays nothing.
  await expect(page.getByRole("status")).toHaveText(COPY.nothingFound);
  expect(opened).toEqual([]);
});

/**
 * Read-only on purpose: pressing the row here would write video ids onto the `Track` rows
 * every other spec's playlists share. Where the queue is offered is what this one is about.
 */
test("moves the queue into the ••• sheet when Spotify resolved the playlist", async ({
  page,
}) => {
  const shelf = await createShelf("youtube-sheet", [RESOLVED_BOOK]);
  const [saved] = shelf.playlists;
  await logIn(page, shelf);
  await openFromLibrary(page, saved!);

  // Save and Play are the two controls that belong in the row the design draws.
  await expect(queueButton(page)).toHaveCount(0);

  await page.getByRole("button", { name: "Playlist options" }).click();
  await expect(queueButton(page)).toBeVisible();
});
