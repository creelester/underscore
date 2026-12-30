import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { AppBackdrop } from '@/components/app-backdrop';
import { LogoLockup } from '@/components/logo-lockup';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useDemoSession } from '@/features/demo/use-demo-session';

/**
 * The shareable way in: `/demo`, and `underscore://demo` on native, signs the visitor into
 * the shared demo account rather than asking them to find the button on the splash.
 *
 * Nothing navigates on success. The root layout guards the signed-out screens on
 * `!session`, so the session landing flips that guard and moves them to the shelf itself.
 */
export default function Demo() {
  const { mutate, isError } = useDemoSession();
  const started = useRef(false);

  useEffect(() => {
    // Once per visit: a remount must not spend another of the sign-in route's hourly
    // allowance, which is shared across every reader behind the platform edge.
    if (started.current) return;
    started.current = true;
    mutate();
  }, [mutate]);

  return (
    <View className="flex-1">
      <AppBackdrop />

      <View className="px-screen-wide flex-1 items-center justify-center gap-6">
        <LogoLockup />

        {isError ? (
          <View className="w-full gap-3">
            <Text className="text-ink-faint font-body text-body-sm text-center">
              The demo could not be opened. Try signing in instead.
            </Text>
            <Button
              size="lg"
              variant="secondary"
              onPress={() => router.replace('/login')}>
              <Text>I already have an account</Text>
            </Button>
          </View>
        ) : (
          <Text className="text-ink-muted font-body text-body-sm text-center">
            Opening the demo…
          </Text>
        )}
      </View>
    </View>
  );
}
