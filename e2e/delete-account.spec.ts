import { test as base, expect, type Page } from "@playwright/test";

import {
  SPLASH_TAGLINE,
  expectSignedInApp,
  fillLoginForm,
  logIn,
  signOutToLogin,
  signUpOverApi,
  type Account,
} from "./helpers";

/**
 * Deleting an account: the Settings link, the confirmation screen
 * (app/src/app/(app)/delete-account.tsx), and what is left of the reader afterwards.
 *
 * Every test here destroys the account it runs against, so each takes a brand-new one
 * from the `account` fixture — the seeded user is read-only and shared by the suite.
 *
 * Two branches are deliberately uncovered. The social-only path (no password, deleted on
 * session freshness) belongs to a reader who signed in through Google or Spotify, and
 * that round trip leaves localhost. `SESSION_EXPIRED` needs a session older than Better
 * Auth's freshness window, which no test can wait out.
 */

const COPY = {
  // The Settings link and the screen's own heading are the same words, so arrival is
  // asserted on the URL and the confirm button instead of on a heading.
  link: "Delete account",
  confirm: "Delete my account",
  // Retired by a testID on the screen's ControlledInput, if one is ever added.
  password: "Your password",
  socialOnly: "You sign in through Google or Spotify",
  // Better Auth's own wording, surfaced verbatim by the screen.
  wrongPassword: "Invalid password",
  signInRefused: "Invalid email or password",
} as const;

const test = base.extend<{ account: Account }>({
  account: async ({}, use) => {
    const { account, api } = await signUpOverApi("delete-account");
    // The browser signs in for itself; this context only existed to mint the account.
    await api.dispose();
    await use(account);
  },
});

/** From the signed-in app to the delete screen, the way a reader reaches it. */
async function openDeleteAccount(page: Page) {
  await page.getByRole("tab", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings$/);

  // A `Link asChild` around a Button: expo-router's own `role="link"` is spread over the
  // Button's `role="button"`, so on web it really is a link, like Reset password beside it.
  await page.getByRole("link", { name: COPY.link }).click();

  await expect(page).toHaveURL(/\/delete-account$/);
  await expect(page.getByRole("button", { name: COPY.confirm })).toBeVisible();
}

test("asks an email account to confirm with its password", async ({ page, account }) => {
  await logIn(page, account);
  await openDeleteAccount(page);

  // `useHasPassword` found the credential account, so this is the password branch.
  await expect(page.getByPlaceholder(COPY.password)).toBeVisible();
  await expect(page.getByText(COPY.socialOnly)).toBeHidden();
});

test("deletes the account and drops the reader back on the splash", async ({
  page,
  account,
}) => {
  await logIn(page, account);
  await openDeleteAccount(page);

  await page.getByPlaceholder(COPY.password).fill(account.password);
  await page.getByRole("button", { name: COPY.confirm }).click();

  // The screen signs out after deleting, and `Stack.Protected` in the root layout sends
  // a session-less reader to the signed-out group's fallback.
  await expect(page).toHaveURL(/\/splash$/);
  await expect(page.getByText(SPLASH_TAGLINE)).toBeVisible();
});

test("refuses a wrong password and leaves the account intact", async ({ page, account }) => {
  await logIn(page, account);
  await openDeleteAccount(page);

  await page.getByPlaceholder(COPY.password).fill("not-the-right-password");
  await page.getByRole("button", { name: COPY.confirm }).click();

  await expect(page.getByText(COPY.wrongPassword)).toBeVisible();
  await expect(page).toHaveURL(/\/delete-account$/);

  // Still signed in: the reader can walk back into the app unaided.
  await page.getByRole("button", { name: /Back/ }).click();
  await expectSignedInApp(page);

  // And signing back in proves the row survived, not just the session holding it open.
  await signOutToLogin(page);
  await fillLoginForm(page, account.email, account.password);
  await page.getByRole("button", { name: "Log in" }).click();

  await expectSignedInApp(page);
});

test("rejects the old session and the old credentials once the account is gone", async ({
  page,
  account,
}) => {
  await logIn(page, account);
  await openDeleteAccount(page);

  await page.getByPlaceholder(COPY.password).fill(account.password);
  await page.getByRole("button", { name: COPY.confirm }).click();
  await expect(page).toHaveURL(/\/splash$/);

  // A signed-in route is no longer reachable, on a fresh load rather than a client-side
  // navigation — so the session is gone, not merely navigated away from.
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/splash$/);
  await expect(page.getByText(SPLASH_TAGLINE)).toBeVisible();

  // And the credentials no longer open one, with the same wording an unknown address gets.
  await page.goto("/login");
  await fillLoginForm(page, account.email, account.password);
  await page.getByRole("button", { name: "Log in" }).click();

  await expect(page.getByText(COPY.signInRefused)).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});
