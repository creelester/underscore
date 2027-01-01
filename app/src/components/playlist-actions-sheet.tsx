import { ListVideo, RefreshCw, Share2, X, type LucideIcon } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { pressed } from '@/lib/pressed';
import { useTheme } from '@/lib/use-theme';
import { cn } from '@/lib/utils';

/**
 * The `•••` menu. The design lists five items; Rename and Regenerate are absent
 * until their endpoints exist, rather than shown as controls that do nothing.
 */

type Action = { icon: LucideIcon; label: string; onPress: () => void; isDestructive?: boolean };

export function PlaylistActionsSheet({
  isOpen,
  onClose,
  title,
  summary,
  canSync,
  canQueueOnYoutube,
  onSync,
  onShare,
  onOpenYoutube,
  onDelete,
  isSyncing,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  summary: string;
  /** False for a playlist no catalogue resolved: there is nothing for Spotify to hold. */
  canSync: boolean;
  /** False where the screen already offers the queue as a button of its own. */
  canQueueOnYoutube: boolean;
  onSync: () => void;
  onShare: () => void;
  onOpenYoutube: () => void;
  onDelete: () => void;
  /** A sync already running; the row says so rather than starting a second one. */
  isSyncing: boolean;
}) {
  const { theme } = useTheme();

  const actions: Action[] = [
    ...(canSync
      ? [
          {
            icon: RefreshCw,
            label: isSyncing ? 'Syncing with Spotify…' : 'Sync with Spotify',
            onPress: onSync,
          },
        ]
      : []),
    ...(canQueueOnYoutube
      ? [{ icon: ListVideo, label: 'Listen on YouTube', onPress: onOpenYoutube }]
      : []),
    { icon: Share2, label: 'Share', onPress: onShare },
    { icon: X, label: 'Delete playlist', onPress: onDelete, isDestructive: true },
  ];

  return (
    <Sheet isOpen={isOpen} onClose={onClose} label="Playlist options">
      <View className="gap-0.5 px-2.5 pb-2.5">
        <Text className="text-foreground font-display text-body">{title}</Text>
        <Text className="text-ink-faint font-body text-body-sm">{summary}</Text>
      </View>

      {actions.map(({ icon: Icon, label, onPress, isDestructive }) => (
        <Pressable
          key={label}
          role="button"
          onPress={onPress}
          disabled={isSyncing}
          className="flex-row items-center gap-3.5 px-2.5 py-3.5"
          style={pressed}>
          <View className="w-5 items-center">
            <Icon
              size={18}
              strokeWidth={1.8}
              color={isDestructive ? theme.destructive : theme.inkMuted}
            />
          </View>
          <Text
            className={cn(
              'font-display-medium text-body',
              isDestructive ? 'text-destructive' : 'text-foreground'
            )}>
            {label}
          </Text>
        </Pressable>
      ))}
    </Sheet>
  );
}
