import { View } from 'react-native';

import { SettingsSection } from '@/components/settings-row';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useInstallPrompt } from '@/lib/use-install-prompt';

/** Renders nothing on native, once installed, or once dismissed. */
export function InstallHint() {
  const { state, install, dismiss } = useInstallPrompt();

  if (state === 'hidden') return null;

  return (
    <SettingsSection label="Install">
      <View className="gap-3">
        <Text className="text-ink-muted font-body text-body-sm">
          {state === 'ios'
            ? 'Tap Share, then Add to Home Screen, to keep Under Score a tap away.'
            : 'Keep Under Score on your home screen and open it without browser chrome.'}
        </Text>
        <View className="flex-row gap-3">
          {state === 'available' && (
            <Button variant="secondary" size="sm" onPress={install}>
              <Text>Install</Text>
            </Button>
          )}
          <Button variant="text" size="sm" onPress={dismiss}>
            <Text className="text-ink-muted">Dismiss</Text>
          </Button>
        </View>
      </View>
    </SettingsSection>
  );
}
