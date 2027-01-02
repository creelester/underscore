import { expect, request, test as base } from "@playwright/test";

import { E2E_UPSTREAM_URL } from "../playwright.config";
import { fixtureBook } from "./fixtures/catalog";
import { ANCHOR_COUNT, REFUSED_ANCHORS, REFUSED_BOOK_ID } from "./fixtures/tracks";
import {
  GENERATE_TIMEOUT_MS,
  createShelf,
  expectTrackRow,
  expectedPlaylistName,
  logIn,
  playlistHeader,
  searchLibrary,
} from "./helpers";

/**
 * Generating while Spotify refuses the app — a 403 on every catalogue search, which is
 * what the Web API answers while the account owning our Spotify app has no Premium.
 *
 * The reader used to land on `We couldn't score this one.` with nothing on it. Now the
 * generator ships Claude's anchors as tracks no catalogue confirmed, so what is asserted
 * here is a playlist: Claude's names and artists on the rows, and the playlist saved to
 * the shelf like any other.
 *
 * The refusal is set on the fixture server's own control surface and only ever applies to
 * `REFUSED_ANCHORS` — the thirty this one book is suggested. The fixture server is one
 * process shared by every worker, so a refusal that caught every search would corrupt
 * whichever other generation was in flight beside this one.
 */

const BOOK = fixtureBook(REFUSED_BOOK_ID);

/** Unique to this book across the fixture catalogue, so one row comes back. */
const SEARCH_TERM = "cinder";

/**
 * The error screen this path used to end on, matched on its heading. It is
 * app/src/app/(app)/playlist.tsx's copy; a `testID` on that view would retire it.
 */
const SCORING_FAILED = "We couldn't score this one.";

/**
 * The hero's summary line, and what proves the refusal happened: only a catalogue knows
 * how long a track is, so the runtime is dropped rather than printed as `0 min`. A
 * generation that had resolved these thirty would say an hour and a half beside them.
 */
const SUMMARY = `${ANCHOR_COUNT} tracks`;

const test = base.extend<{ refuseCatalogue: () => Promise<void> }>({
  refuseCatalogue: async ({}, use) => {
    const api = await request.newContext({ baseURL: E2E_UPSTREAM_URL });
    const set = async (refused: boolean) => {
      const response = await api.post("/e2e/spotify/refuse-catalogue", { data: { refused } });
      expect(response.status()).toBe(200);
    };

    await use(() => set(true));

    // Cleared whatever the test did, so a spec can never leak the refusal into the next.
    await set(false);
    await api.dispose();
  },
});

test("ships Claude's list when Spotify refuses the app, and keeps it", async ({
  page,
  refuseCatalogue,
}) => {
  // Generation writes a playlist and spends a billed-route budget, so this takes an
  // account of its own rather than the seeded one.
  await logIn(page, await createShelf("spotify-refused", []));
  await refuseCatalogue();

  await searchLibrary(page, SEARCH_TERM);
  await page.getByRole("button", { name: BOOK.title }).click();
  await expect(page).toHaveURL(new RegExp(`/book/${BOOK.googleBooksId}$`));

  await page.getByRole("button", { name: /^Analyze/ }).click();
  await expect(page.getByText(BOOK.analysis.summary)).toBeVisible();

  await page.getByRole("button", { name: /^Generate playlist/ }).click();

  // A playlist, not the dead end the refusal used to be. Scoped to the hero: the screens
  // the flow pushed from stay mounted underneath.
  await expect(
    playlistHeader(page).getByText(expectedPlaylistName(BOOK), { exact: true }),
  ).toBeVisible({ timeout: GENERATE_TIMEOUT_MS });
  await expect(page.getByText(SCORING_FAILED)).toHaveCount(0);

  // Claude's own names and artists, and no length behind any of them.
  await expectTrackRow(page, REFUSED_ANCHORS[0]);
  await expectTrackRow(page, REFUSED_ANCHORS[REFUSED_ANCHORS.length - 1]);
  await expect(page.getByText(SUMMARY, { exact: true })).toBeVisible();

  // Back to the library, reloaded, so the row is one the shelf serves rather than one
  // React Query is still holding from the generation.
  await page.getByRole("tab", { name: "Library" }).click();
  await expect(page).toHaveURL(/\/library$/);
  await page.reload();

  await expect(page.getByRole("button", { name: expectedPlaylistName(BOOK) })).toBeVisible();
});
