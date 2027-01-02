import { MeResponseSchema } from '@underscore/shared';
import { useQuery } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';
import { useSessionUser } from '@/lib/auth-client';

/**
 * What the server says about this session. Keyed by account because nothing clears the
 * query cache on `authClient.signOut()` — under a flat key one visitor's answer would
 * outlive their session and govern the next reader's controls in the same tab.
 */
function useMe() {
  const email = useSessionUser()?.email;

  return useQuery({
    queryKey: ['me', email],
    queryFn: async () => {
      const { data } = await apiClient.get('/api/me');
      return MeResponseSchema.parse(data);
    },
    enabled: !!email,
    // Fixed for the life of an account, so re-asking buys nothing.
    staleTime: Infinity,
  });
}

/**
 * Whether this session is the shared demo account. The server's verdict, not ours: the demo
 * address is a server-side credential, and anything the Expo bundle can reach is public.
 *
 * False until the answer lands, so a real reader never watches their own controls come
 * back to life.
 */
export function useIsDemo(): boolean {
  return useMe().data?.isDemo ?? false;
}

/**
 * Whether this deployment can build a YouTube queue at all — it needs a key the
 * environment may not carry. False until the answer lands: a button that arrives a moment
 * late beats one that answers 502, which is what production did before this existed.
 */
export function useCanQueueOnYoutube(): boolean {
  return useMe().data?.youtubeQueue ?? false;
}
