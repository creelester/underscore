import {
  expoClient,
  getSetCookie,
  storageAdapter,
} from '@better-auth/expo/client';
import type { BetterAuthClientPlugin } from 'better-auth/client';
import { emailOTPClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

const scheme = Constants.expoConfig?.scheme;
const appScheme = Array.isArray(scheme) ? scheme[0] : (scheme ?? 'underscore');

const STORAGE_PREFIX = 'underscore';

// expoClient's published types don't structurally match BetterAuthClientPlugin
// at this better-auth version; runtime behavior is unaffected.
const expoAuthPlugin = expoClient({
  scheme: appScheme,
  storagePrefix: STORAGE_PREFIX,
  storage: SecureStore,
}) as unknown as BetterAuthClientPlugin;

export const authClient = createAuthClient({
  baseURL: process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000',
  plugins: [emailOTPClient(), expoAuthPlugin],
});

export const { signIn, signUp, signOut, useSession } = authClient;

/**
 * Hands the plugin a session it did not create, for the demo sign-in: the password lives
 * only on the server, so the app is given the finished cookie instead of credentials.
 * Built from the plugin's own exported helpers, but the key it writes is not a documented
 * integration point — if `@better-auth/expo` changes it, demo sign-in breaks on native and
 * the web-only e2e suite will not notice.
 */
export function storeSessionCookie(setCookieHeader: string): void {
  const store = storageAdapter(SecureStore);
  const key = `${STORAGE_PREFIX}_cookie`;
  store.setItem(key, getSetCookie(setCookieHeader, store.getItem(key) ?? undefined));
}

/**
 * The session's `data` infers as `never` through the plugin cast above, so the fields we
 * actually read are named here rather than asserted at each call site.
 */
export type SessionUser = { name: string; email: string; emailVerified: boolean };

export function useSessionUser(): SessionUser | undefined {
  const { data } = useSession();
  return (data as { user?: SessionUser } | null | undefined)?.user;
}
