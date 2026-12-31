import {
  DEFAULT_MOOD,
  isUnresolved,
  spotifyPlaylistDeepLink,
  spotifyPlaylistWebUrl,
  type Playlist,
} from '@underscore/shared';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { Play } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, Share, View } from 'react-native';

import { AppBackdrop } from '@/components/app-backdrop';
import { DeletePlaylistSheet } from '@/components/delete-playlist-sheet';
import { PlaylistActionsSheet } from '@/components/playlist-actions-sheet';
import { PlaylistHero } from '@/components/playlist-hero';
import { PlaylistSavedSheet } from '@/components/playlist-saved-sheet';
import { TrackRow } from '@/components/track-row';
import { Button } from '@/components/ui/button';
import { AppTabBar } from '@/components/ui/tab-bar';
import { Text } from '@/components/ui/text';
import { Toast } from '@/components/ui/toast';
import { useDeletePlaylist } from '@/features/bookshelf/use-delete-playlist';
import { useLinkSpotify } from '@/features/music-connector/use-link-spotify';
import { useMusicConnectorStatus } from '@/features/music-connector/use-music-connector-status';
import { useExportPlaylist, useSyncPlaylist } from '@/features/playlists/use-export-playlist';
import { isApiError } from '@/lib/api-client';
import { moodSentence, playlistEyebrow, trackSummary } from '@/lib/playlist-display';

/**
 * The scored playlist — where generation lands and what the bookshelf opens, which is why
 * it is a component rather than living in either route.
 *
 * Every control here goes through Spotify, so each one connects it first if it has to.
 * Nothing on screen is inert: the actions the design shows that have no endpoint yet
 * (rename, regenerate, removing a track) are absent, not disabled.
 */

const TOAST_MS = 2200;

export function PlaylistView({ playlist }: { playlist: Playlist }) {
  const [actionsOpen, setActionsOpen] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [toast, setToast] = useState<string>();

  const { data: status } = useMusicConnectorStatus();
  const link = useLinkSpotify();
  const exportPlaylist = useExportPlaylist(playlist.id);
  const sync = useSyncPlaylist(playlist.id);
  const deletePlaylist = useDeletePlaylist(playlist.id);

  const flash = useFlash(setToast);

  const moods = playlist.moodProfile.mood;
  const isSaved = !!playlist.spotifyPlaylistId;
  // Nothing resolved, so every Spotify control here would act on tracks it has no id for.
  const unresolved = isUnresolved(playlist);
  const isPending = link.isPending || exportPlaylist.isPending || sync.isPending;

  /** Connects Spotify if it is not yet. False means the reader has been told why not. */
  const connectIfNeeded = async (): Promise<boolean> => {
    if (status?.linked) return true;

    const { linked } = await link.mutateAsync();
    // A refused grant and a dismissed browser are indistinguishable here, so the wording
    // cannot name which happened.
    if (!linked) flash('Spotify was not connected.');
    return linked;
  };

  /**
   * The playlist's Spotify id, connecting and saving on the way the first time — every
   * control needs it, and none should make the reader go and press another one first.
   * `undefined` means it did not happen and the toast has already said why.
   */
  const savedPlaylistId = async (): Promise<string | undefined> => {
    if (playlist.spotifyPlaylistId) return playlist.spotifyPlaylistId;

    try {
      if (!(await connectIfNeeded())) return undefined;

      const { spotifyPlaylistId } = await exportPlaylist.mutateAsync();
      return spotifyPlaylistId;
    } catch (error) {
      flash(isApiError(error) ? error.message : 'Could not reach Spotify.');
      return undefined;
    }
  };

  const save = async () => {
    if (isSaved) {
      setSavedOpen(true);
      return;
    }
    if (await savedPlaylistId()) setSavedOpen(true);
  };

  const openInSpotify = async () => {
    const spotifyPlaylistId = await savedPlaylistId();
    if (!spotifyPlaylistId) return;

    setSavedOpen(false);
    try {
      await Linking.openURL(spotifyPlaylistDeepLink(spotifyPlaylistId));
    } catch {
      // No Spotify app on the device — the web player is the same playlist.
      await Linking.openURL(spotifyPlaylistWebUrl(spotifyPlaylistId));
    }
  };

  const share = async () => {
    setActionsOpen(false);
    const spotifyPlaylistId = await savedPlaylistId();
    if (!spotifyPlaylistId) return;

    const url = spotifyPlaylistWebUrl(spotifyPlaylistId);
    // `message` as well as `url`: Android's share sheet ignores `url` entirely.
    await Share.share({ message: url, url });
  };

  const resync = async () => {
    setActionsOpen(false);
    try {
      await sync.mutateAsync();
      flash('Synced with Spotify.');
    } catch (error) {
      flash(isApiError(error) ? error.message : 'Could not reach Spotify.');
    }
  };

  const confirmDelete = () => {
    setActionsOpen(false);
    setDeleteOpen(true);
  };

  const remove = async () => {
    try {
      await deletePlaylist.mutateAsync();
      setDeleteOpen(false);
      // No `Playlist deleted` toast, unlike the prototype: it would unmount with this
      // screen, and the row gone from the library says it.
      router.dismissTo('/library');
    } catch (error) {
      setDeleteOpen(false);
      flash(isApiError(error) ? error.message : 'Could not delete this playlist.');
    }
  };

  const summary = trackSummary(playlist);

  return (
    <View className="flex-1">
      <AppBackdrop />

      {/* Wraps the toast too, so it rises above the bar instead of behind it. */}
      <View className="flex-1">
        <PlaylistHero
          moods={moods}
          coverUrl={playlist.book.thumbnailUrl}
          bookTitle={playlist.book.title}
          eyebrow={playlistEyebrow(playlist)}
          title={playlist.name}
          onOpenActions={() => setActionsOpen(true)}
        />

        <ScrollView
          className="flex-1"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            gap: 16,
            paddingHorizontal: 22,
            paddingTop: 18,
            // The tab bar below carries the bottom inset.
            paddingBottom: 28,
          }}>
          <View className="gap-1">
            <Text className="text-ink-muted font-body text-body-sm">
              {moodSentence(playlist.moodProfile)}
            </Text>
            <Text className="text-ink-faint font-body text-body-sm">{summary}</Text>
            {isSaved && !unresolved && (
              <Text className="text-ink-faint font-mono mt-[2px] text-[12px]">
                {sync.isPending ? 'Syncing with Spotify…' : 'Synced with Spotify'}
              </Text>
            )}
          </View>

          {/* Ours, where the design has no state for it: the list exists but nothing
              backs it, so saying so beats a row of controls that cannot work. */}
          {unresolved && (
            <View className="gap-1">
              <Text className="text-foreground font-display text-body">
                Not matched to a music service.
              </Text>
              <Text className="text-ink-muted font-body text-body-sm">
                Spotify turned us away while this was scored, so these are Claude&apos;s
                picks on their own — no artwork and no lengths. Find opens a YouTube
                search for any of them.
              </Text>
            </View>
          )}

          {!unresolved && (
            <View className="flex-row items-center gap-3">
              <Button size="lg" className="flex-1" disabled={isPending} onPress={save}>
                <Text>{isSaved ? 'Saved ✓' : 'Save to Spotify'}</Text>
              </Button>
              {/* The design plays here in-app. There is no in-app player, and the MVP's
                  playback is the hand-off, so this opens Spotify — saving first if needed. */}
              <Button
                size="lg"
                icon={Play}
                iconFill
                aria-label="Open in Spotify"
                disabled={isPending}
                onPress={openInSpotify}
              />
            </View>
          )}

          {/* Ours, where the design has no state for it. Said before the attempt because
              Spotify turns an unapproved account away at its own consent screen, leaving
              us no error to report. */}
          {!unresolved && status && !status.linked && (
            <Text className="text-ink-faint font-body text-body-sm">
              Spotify only approves a few accounts for a demo app, so saving and opening may
              not work for you.
            </Text>
          )}

          <View>
            {playlist.tracks.map(({ track, position }) => (
              <TrackRow
                key={position}
                track={track}
                // Alternating across the pair, as the design's rows do.
                mood={moods[position % Math.max(moods.length, 1)] ?? DEFAULT_MOOD}
              />
            ))}
          </View>

          {playlist.isTooShort && (
            <Text className="text-ink-faint font-body text-body-sm">
              A smaller playlist than usual — fewer tracks than expected turned up on Spotify.
            </Text>
          )}
        </ScrollView>

        <Toast message={toast} />
      </View>

      {/* Cristina's, against the prototype: it ends the scoring flow with no way out
          but `← Back`. */}
      <AppTabBar />

      <PlaylistActionsSheet
        isOpen={actionsOpen}
        onClose={() => setActionsOpen(false)}
        title={playlist.name}
        summary={summary}
        canSync={!unresolved}
        onSync={resync}
        onShare={share}
        onDelete={confirmDelete}
        isSyncing={sync.isPending}
      />

      <DeletePlaylistSheet
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={remove}
        title={playlist.name}
        isExported={isSaved}
        isDeleting={deletePlaylist.isPending}
      />

      <PlaylistSavedSheet
        isOpen={savedOpen}
        onClose={() => setSavedOpen(false)}
        title={playlist.name}
        onOpenSpotify={openInSpotify}
      />
    </View>
  );
}

/** Clears the toast on its own, and on unmount so a late timer cannot set state. */
function useFlash(setToast: (message?: string) => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  return useCallback(
    (message: string) => {
      clearTimeout(timer.current);
      setToast(message);
      timer.current = setTimeout(() => setToast(undefined), TOAST_MS);
    },
    [setToast]
  );
}
