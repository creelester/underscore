import { useQuery } from '@tanstack/react-query';

import { authClient } from '@/lib/auth-client';

type LinkedAccount = { providerId: string };

/**
 * Whether the account can be confirmed with a password. A reader who only ever signed in
 * through Google or Spotify has none, and Better Auth falls back to session freshness for
 * them, so the screen that asks has to know which it is.
 */
export function useHasPassword() {
  return useQuery({
    queryKey: ['linked-accounts'],
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await authClient.listAccounts();
      if (error) throw new Error(error.message ?? 'Could not read your sign-in methods');

      const accounts = (data ?? []) as LinkedAccount[];
      return accounts.some((account) => account.providerId === 'credential');
    },
  });
}
