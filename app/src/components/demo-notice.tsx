import { View } from 'react-native';

import { Text } from '@/components/ui/text';

/**
 * Ours, not the design's — the prototype has no demo state. Both notices live here so the
 * one-playlist rule is worded the same wherever a visitor meets it.
 */

/** The alert at the top of Settings, where most of the controls are inert. */
export function DemoNotice() {
  return (
    <View className="bg-surface border-border rounded-card gap-1.5 border p-4">
      <Text className="text-foreground font-display text-body">You’re in the demo</Text>
      <Text className="text-ink-muted font-body text-body-sm">
        This account is shared, so it keeps one playlist and most settings are read-only. Sign
        up for a shelf of your own.
      </Text>
    </View>
  );
}

/** Shown beside a scoring control the demo's one-playlist cap has turned off. */
export function DemoLimitNote() {
  return (
    <Text className="text-ink-faint font-body text-body-sm">
      The demo keeps one playlist. Delete it to score another book.
    </Text>
  );
}
