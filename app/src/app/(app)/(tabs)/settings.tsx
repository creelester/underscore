import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Link, type Href } from 'expo-router';
import { useMemo, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import AppleMusicIcon from '@/assets/images/apple-music-icon.svg';
import SpotifyIcon from '@/assets/images/spotify-icon.svg';
import { DemoNotice } from '@/components/demo-notice';
import { InstallHint } from '@/components/install-hint';
import { SettingsRow, SettingsSection } from '@/components/settings-row';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { VerifyEmailCard } from '@/components/verify-email-card';
import { useIsDemo } from '@/features/account/use-me';
import { useBookshelf } from '@/features/bookshelf/use-bookshelf';
import { useDisconnectSpotify } from '@/features/music-connector/use-disconnect-spotify';
import { useLinkSpotify } from '@/features/music-connector/use-link-spotify';
import { useMusicConnectorStatus } from '@/features/music-connector/use-music-connector-status';
import { MOOD_STOPS, angleToPoints } from '@/lib/gradients';
import { authClient, useSessionUser } from '@/lib/auth-client';
import { MOTION } from '@/lib/theme';
import { setThemeOverride } from '@/lib/theme-preference';
import { useTheme } from '@/lib/use-theme';

const AVATAR = 60;
const SERVICE_ICON = 36;

const DIAGONAL = angleToPoints(135);

export default function SettingsScreen() {
  const user = useSessionUser();
  const { isLight } = useTheme();
  // Everything the demo turns off writes to the account every visitor shares. What only
  // touches this device — the theme switch, the install hint — stays live.
  const isDemo = useIsDemo();

  return (
    <ScrollView
      className="flex-1"
      contentContainerClassName="gap-4"
      showsVerticalScrollIndicator={false}>
      <Text className="text-foreground font-display text-display-md tracking-tight">
        Settings
      </Text>

      {isDemo && <DemoNotice />}

      {user && <Profile name={user.name} />}
      {/* Hidden rather than disabled in the demo: a visitor cannot reach that inbox, so
          confirming is a task they can never finish. */}
      {user && !user.emailVerified && !isDemo && <VerifyEmailCard email={user.email} />}

      <SettingsSection label="Connected">
        {/* Cristina's call: the services' own marks, where the design has gradient discs. */}
        <SpotifyRow isDemo={isDemo} />
        <SettingsRow
          dimmed
          title="Apple Music"
          subtitle="Coming soon"
          leading={<AppleMusicIcon width={SERVICE_ICON} height={SERVICE_ICON} />}
        />
      </SettingsSection>

      <InstallHint />

      {/* The design's App icon, Nudge and Explicit tracks rows are cut from the MVP. */}
      <SettingsSection label="Preferences">
        <SettingsRow
          label="Light theme"
          trailing={
            <Switch
              checked={isLight}
              onCheckedChange={(light) => setThemeOverride(light ? 'light' : 'dark')}
              accessibilityLabel="Light theme"
            />
          }
        />
      </SettingsSection>

      {/* Reset password is ours, not the design's: without it the signed-in reset flow
          has no way in. */}
      <View className="flex-row gap-3">
        <Button variant="secondary" size="sm" onPress={() => authClient.signOut()}>
          <Text>Sign out</Text>
        </Button>
        <AccountLink href="/change-password" isDemo={isDemo}>
          <Button variant="secondary" size="sm" disabled={isDemo}>
            <Text>Reset password</Text>
          </Button>
        </AccountLink>
      </View>

      {/* Its own screen rather than a confirm sheet here: deleting needs the password
          typed, and the consequences read, before the destructive control is in reach. */}
      <View className="flex-row">
        <AccountLink href="/delete-account" isDemo={isDemo}>
          <Button variant="text" size="sm" disabled={isDemo}>
            <Text className="text-destructive">Delete account</Text>
          </Button>
        </AccountLink>
      </View>
    </ScrollView>
  );
}

/**
 * A route button that is genuinely unreachable in the demo. The disabled `Button` inside is
 * not enough on its own: `Link asChild` renders an anchor on web whose `href` stays live
 * under a plain `disabled`, the same way `TabTrigger`'s does. Dropping the link is what
 * makes it inert.
 */
function AccountLink({
  href,
  isDemo,
  children,
}: {
  href: Href;
  isDemo: boolean;
  children: ReactNode;
}) {
  if (isDemo) return <>{children}</>;

  return (
    <Link href={href} asChild>
      {children}
    </Link>
  );
}

function Profile({ name }: { name: string }) {
  const bookshelf = useBookshelf();
  const avatarUrl = useMusicConnectorStatus().data?.avatarUrl;
  const booksScored = useMemo(
    () => new Set(bookshelf.data?.map((playlist) => playlist.book.id)).size,
    [bookshelf.data],
  );

  return (
    <View className="flex-row items-center gap-4">
      {/* Cristina's call: the Spotify picture, with the design's gradient as the fallback. */}
      {avatarUrl ? (
        <Image
          testID="profile-avatar"
          source={avatarUrl}
          transition={MOTION.durMed}
          accessibilityIgnoresInvertColors
          style={{ width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2 }}
        />
      ) : (
        <LinearGradient
          colors={MOOD_STOPS.nostalgic}
          {...DIAGONAL}
          style={{ width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2 }}
        />
      )}
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} className="text-foreground font-display text-body">
          {name}
        </Text>
        {bookshelf.data && (
          <Text className="text-ink-muted font-body text-body-sm">
            {booksScored} {booksScored === 1 ? 'book' : 'books'} scored
          </Text>
        )}
      </View>
    </View>
  );
}

/** The design shows the Spotify account's address; we store none, so this says state instead. */
function SpotifyRow({ isDemo }: { isDemo: boolean }) {
  const status = useMusicConnectorStatus();
  const link = useLinkSpotify();
  const disconnect = useDisconnectSpotify();

  const isLinked = !!status.data?.linked;
  const isBusy = link.isPending || disconnect.isPending;

  // The demo caveat rides the subtitle: Spotify ends the round trip at its own consent
  // screen for an unapproved account, so a failure here would never reach `link.isError`.
  let subtitle = isLinked ? 'Connected' : 'Not connected — a demo allows a few approved accounts';
  if (link.isError || disconnect.isError) subtitle = 'Could not reach Spotify';

  return (
    <SettingsRow
      title="Spotify"
      subtitle={status.isPending ? undefined : subtitle}
      leading={<SpotifyIcon width={SERVICE_ICON} height={SERVICE_ICON} />}
      trailing={
        !status.isPending && (
          <Button
            variant="secondary"
            size="sm"
            disabled={isBusy || isDemo}
            onPress={() => (isLinked ? disconnect.mutate() : link.mutate())}>
            <Text>{isLinked ? 'Disconnect' : 'Connect'}</Text>
          </Button>
        )
      }
    />
  );
}
