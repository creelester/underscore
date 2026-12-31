import {
  DEMO_PLAYLIST_LIMIT,
  DemoAvailabilityResponseSchema,
  DemoSessionResponseSchema,
} from '@underscore/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Platform } from 'react-native';

import { useIsDemo } from '@/features/account/use-me';
import { useBookshelf } from '@/features/bookshelf/use-bookshelf';
import { demoKeys } from '@/features/demo/keys';
import { apiClient } from '@/lib/api-client';
import { authClient, storeSessionCookie, useSession } from '@/lib/auth-client';

/**
 * Whether this deployment has a demo account configured. Asked rather than assumed so the
 * splash never offers a button that cannot work — the credentials live only on the server.
 */
export function useDemoAvailability() {
  return useQuery({
    queryKey: demoKeys.availability(),
    queryFn: async () => {
      const { data } = await apiClient.get('/api/demo-session');
      return DemoAvailabilityResponseSchema.parse(data);
    },
    // Fixed at deploy time, so re-asking during a visit buys nothing.
    staleTime: Infinity,
  });
}

/**
 * Signs the reader in as the demo account. The server answers with Better Auth's own
 * session cookie, so the session is re-read from it rather than built from the response.
 */
export function useDemoSession() {
  const { refetch } = useSession();

  return useMutation({
    mutationFn: async () => {
      const isNative = Platform.OS !== 'web';

      // The browser is handed the cookie directly and never sees it. Native asks for it in
      // the body instead, having no jar to put a Set-Cookie into.
      const { data: body } = await apiClient.post(
        '/api/demo-session',
        undefined,
        isNative ? { headers: { 'x-underscore-client': 'native' } } : undefined,
      );

      if (isNative) storeSessionCookie(DemoSessionResponseSchema.parse(body).cookie);

      // Better Auth refreshes its session store only for its own endpoints, and this one
      // is ours. `getSession()` would read the session back without writing it there,
      // leaving the guard in `_layout.tsx` shut and the reader on the splash.
      await refetch();
      const { data: session } = authClient.$store.atoms.session.get();
      if (!session) throw new Error('The demo session did not take');
    },
  });
}

/**
 * Whether the shared demo account has used up its one playlist. The same test the generate
 * route makes, so the app turns scoring off rather than letting a visitor walk the mood flow
 * into a 403. Gated on loaded data, so scoring starts available and only closes once the
 * shelf is known full.
 */
export function useIsAtDemoLimit(): boolean {
  const isDemo = useIsDemo();
  const { data: playlists } = useBookshelf();

  return isDemo && !!playlists && playlists.length >= DEMO_PLAYLIST_LIMIT;
}
