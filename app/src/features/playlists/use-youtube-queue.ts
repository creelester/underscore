import { YoutubeQueueResponseSchema, type YoutubeQueueResponse } from '@underscore/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { bookshelfKeys } from '@/features/bookshelf/keys';
import { apiClient } from '@/lib/api-client';

/**
 * Twenty YouTube searches, run five at a time, where none is cached yet. Past the
 * client's default, though far short of generation's: no model is in the loop.
 */
const QUEUE_TIMEOUT_MS = 60_000;

/**
 * A mutation, not a query: building the queue writes the resolved video ids onto the
 * `Track` rows, so a refetch or a remount must never set it going again.
 */
export function useYoutubeQueue(playlistId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (): Promise<YoutubeQueueResponse> => {
      const { data } = await apiClient.post(`/api/playlists/${playlistId}/youtube`, undefined, {
        timeout: QUEUE_TIMEOUT_MS,
      });
      return YoutubeQueueResponseSchema.parse(data);
    },
    // The ids are cached on shared `Track` rows, so other playlists see them too.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: bookshelfKeys.all }),
  });
}
