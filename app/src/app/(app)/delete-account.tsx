import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppBackdrop } from '@/components/app-backdrop';
import { ControlledInput } from '@/components/controlled-input';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useHasPassword } from '@/features/account/use-has-password';
import { authClient } from '@/lib/auth-client';
import { deleteAccountSchema, type DeleteAccountValues } from '@/lib/auth-schemas';
import { CONTENT_GAP } from '@/lib/theme';
import { useTopInset } from '@/lib/use-top-inset';

/** Where `← Back` goes with no history to pop, where `router.back()` is a silent no-op. */
const BACK_FALLBACK = '/settings';

const back = () =>
  router.canGoBack() ? router.back() : router.replace(BACK_FALLBACK);

/**
 * Better Auth wants the account password, or a session fresh enough to stand in for one.
 * A reader who only ever used Google or Spotify has no password to give, so they get the
 * second path and are told to sign in again if their session has aged out.
 */
export default function DeleteAccountScreen() {
  const insets = useSafeAreaInsets();
  const topInset = useTopInset();
  const hasPassword = useHasPassword();
  const [error, setErrorMessage] = useState<string>();
  const [isDeleting, setIsDeleting] = useState(false);

  const form = useForm<DeleteAccountValues>({
    resolver: zodResolver(deleteAccountSchema),
    defaultValues: { password: '' },
  });

  const remove = async (password?: string) => {
    setErrorMessage(undefined);
    setIsDeleting(true);

    const { error: deleteError } = await authClient.deleteUser(
      password ? { password } : {},
    );

    if (deleteError) {
      setIsDeleting(false);
      setErrorMessage(
        deleteError.code === 'SESSION_EXPIRED'
          ? 'For your security this needs a recent sign-in. Sign out, sign back in, and try again.'
          : (deleteError.message ?? 'Your account could not be deleted'),
      );
      return;
    }

    // The account is gone server-side, but the client still holds the session it was
    // signed in with; clearing it is what drops the reader back to the splash, because
    // `Stack.Protected` in the root layout guards on the session and nothing else.
    await authClient.signOut().catch(() => {});
  };

  return (
    <View
      className="px-screen flex-1"
      style={{
        gap: CONTENT_GAP,
        paddingTop: topInset + 6,
        paddingBottom: Math.max(insets.bottom, 34),
      }}>
      <AppBackdrop />

      <View className="flex-row">
        <Button variant="text" size="sm" onPress={back}>
          <Text>← Back</Text>
        </Button>
      </View>

      <Text className="text-foreground font-display text-display-md tracking-tight">
        Delete account
      </Text>

      <Text className="text-ink-muted font-body text-body-sm">
        This removes your account, every playlist you have made, and your Spotify
        connection. It cannot be undone, and we cannot get any of it back for you.
      </Text>

      {hasPassword.data === true && (
        <ControlledInput
          control={form.control}
          name="password"
          placeholder="Your password"
          autoComplete="current-password"
          secureTextEntry
          onSubmitEditing={form.handleSubmit(({ password }) => remove(password))}
        />
      )}

      {hasPassword.data === false && (
        <Text className="text-ink-muted font-body text-body-sm">
          You sign in through Google or Spotify, so there is no password to confirm with.
          Deleting needs a recent sign-in instead.
        </Text>
      )}

      {error && (
        <Text className="text-destructive font-body text-body-sm">{error}</Text>
      )}

      {hasPassword.isError && (
        <Text className="text-destructive font-body text-body-sm">
          Your sign-in methods could not be read, so deleting is not safe to offer. Try
          again in a moment.
        </Text>
      )}

      <Button
        variant="destructive"
        size="lg"
        disabled={isDeleting || hasPassword.data === undefined}
        onPress={
          hasPassword.data
            ? form.handleSubmit(({ password }) => remove(password))
            : () => remove()
        }>
        <Text>{isDeleting ? 'Deleting…' : 'Delete my account'}</Text>
      </Button>
    </View>
  );
}
