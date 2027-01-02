import { expect, request, test as base, type Page } from "@playwright/test";

import { E2E_UPSTREAM_URL } from "../playwright.config";
import { fixtureBook } from "./fixtures/catalog";
import { REFUSE_WEB_API_PARAM } from "./fixtures/spotify-user";
import { ANCHOR_COUNT, REFUSED_ANCHORS, REFUSED_BOOK_ID } from "./fixtures/tracks";
import {
  GENERATE_TIMEOUT_MS,
  createShelf,
  expectTrackRow,
  expectedPlaylistName,
  logIn,
  openFromLibrary,
  playlistHeader,
  searchLibrary,
} from "./helpers";

/**
 * What the reader can still do while Spotify refuses the app — a 403 on every Web API
 * call, which is what it answers while the account owning our Spotify app has no Premium.
 * Three flows, each of which the refusal used to end:
 *
 * - **Generating.** The reader landed on `We couldn't score this one.` with nothing on
 *   it. Now the generator ships Claude's anchors as tracks no catalogue confirmed, so
 *   what is asserted is a playlist: Claude's names and artists on the rows, and the
 *   playlist saved to the shelf like any other.
 * - **Connecting.** The callback asked `/me` for the reader's picture and 502'd on the
 *   refusal, throwing away a grant the reader had already given. The picture is cosmetic
 *   now and the grant is stored either way.
 * - **Saving.** The 403 on `POST /me/playlists` was answered `SPOTIFY_NOT_LINKED`, which
 *   told a reader with a live connection to connect — a loop, since connecting was
 *   refused for the same reason. It now says what is actually wrong.
 *
 * Neither refusal is a flag on the fixture server. One process serves every worker, so a
 * catalogue refusal is scoped to `REFUSED_ANCHORS` — the thirty this one book is
 * suggested — and a refused *grant* is marked at the consent screen, so it rides that one
 * reader's token.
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

/** The book for the one test here that needs a playlist the catalogue did resolve. */
const RESOLVED_BOOK = fixtureBook("e2e-ash");

/**
 * Copy, for want of a handle on any of it. `notConnected` and `connected` are the
 * Settings row's two subtitles and `disconnect` its button, all three from
 * app/src/app/(app)/(tabs)/settings.tsx; `saveToSpotify` is the playlist screen's; and
 * `appBlocked` is the server's own `SPOTIFY_APP_BLOCKED` message
 * (server/src/lib/apiError.ts), which that screen shows verbatim in its toast.
 */
const COPY = {
  notConnected: "Not connected — a demo allows a few approved accounts",
  connected: "Connected",
  disconnect: "Disconnect",
  saveToSpotify: "Save to Spotify",
  appBlocked:
    "Spotify is not answering catalogue searches right now. That is on our side, not yours.",
} as const;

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

/**
 * The Spotify row's state, scoped to the row: `Connected` is the section's label as well
 * as this row's subtitle. The row is a title over a subtitle, as `expectTrackRow` is.
 */
const spotifyRow = (page: Page) => page.getByText("Spotify", { exact: true }).locator("..");

async function openSettings(page: Page) {
  await page.getByRole("tab", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings$/);
}

/**
 * Connects Spotify from Settings, on a grant Spotify refuses every Web API call on.
 *
 * The round trip itself is real — our authorize route, the fixture's consent screen, our
 * callback — and only the consent request is rewritten, to ask for a grant that will be
 * refused. Marking the grant rather than the fixture server is what keeps the refusal off
 * a connect flow running in another worker beside this one.
 */
async function connectRefusedSpotify(page: Page) {
  const consent = new URL(`${E2E_UPSTREAM_URL}/authorize`);
  await page.route(
    (url) => url.origin === consent.origin && url.pathname === consent.pathname,
    (route) => {
      const refused = new URL(route.request().url());
      refused.searchParams.set(REFUSE_WEB_API_PARAM, "1");
      return route.continue({ url: refused.toString() });
    },
  );

  await openSettings(page);
  await expect(spotifyRow(page).getByText(COPY.notConnected)).toBeVisible();

  // Armed before the click: the round trip is three redirects between localhost ports and
  // can land before the next line runs.
  const returned = page.waitForURL(/spotify=connected/);
  await page.getByRole("button", { name: "Connect" }).click();
  await returned;

  // Spotify sends the reader back to the app root, which redirects onto the Library tab.
  await expect(page).toHaveURL(/\/library$/);
}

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

test("connects a reader whose Spotify profile the refusal hides", async ({ page }) => {
  // Connecting writes a grant, so this takes an account of its own rather than the
  // seeded one.
  await logIn(page, await createShelf("spotify-blocked-connect", []));

  await connectRefusedSpotify(page);
  await openSettings(page);

  // The regression. `/me` 403d, the callback turned that into a 502, and the reader came
  // back to a raw error page with the grant they had just given thrown away.
  await expect(spotifyRow(page).getByText(COPY.connected, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: COPY.disconnect })).toBeVisible();
  // The picture was the only thing `/me` was called for, so there is none and the
  // profile's gradient stands in.
  await expect(page.getByTestId("profile-avatar")).toHaveCount(0);
});

test("tells a connected reader the app is refused, not that they are", async ({ page }) => {
  const shelf = await createShelf("spotify-blocked-save", [RESOLVED_BOOK]);
  const [saved] = shelf.playlists;
  await logIn(page, shelf);

  await connectRefusedSpotify(page);
  await openFromLibrary(page, saved!);

  await page.getByRole("button", { name: COPY.saveToSpotify }).click();

  // Not `Connect Spotify to put this playlist in your account`, which is what a reader
  // who is already connected used to be told — and connecting is refused too.
  await expect(page.getByRole("status")).toHaveText(COPY.appBlocked);
  // Nothing was saved, so the button still offers to.
  await expect(page.getByRole("button", { name: COPY.saveToSpotify })).toBeVisible();
});
