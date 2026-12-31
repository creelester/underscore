import { MeResponseSchema } from '@underscore/shared';
import { useQuery } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';
import { useSessionUser } from '@/lib/auth-client';

/**
 * Whether this session is the shared demo account. The server's verdict, not ours: the demo
 * address is a server-side credential, and anything the Expo bundle can reach is public.
 *
 * Keyed by account because nothing clears the query cache on `authClient.signOut()` — under
 * a flat key one visitor's `true` would outlive their session and lock the next reader's
 * settings in the same tab. False until the answer lands, so a real reader never watches
 * their own controls come back to life.
 */
export function useIsDemo(): boolean {
  const email = useSessionUser()?.email;

  const { data } = useQuery({
    queryKey: ['me', email],
    queryFn: async () => {
      const { data } = await apiClient.get('/api/me');
      return MeResponseSchema.parse(data);
    },
    enabled: !!email,
    // Fixed for the life of an account, so re-asking buys nothing.
    staleTime: Infinity,
  });

  return data?.isDemo ?? false;
}
