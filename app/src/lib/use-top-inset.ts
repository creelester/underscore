import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Web reports no top inset — there is no status bar to clear, and `DeviceFrame` draws
 * none inside its handset — so a screen written as `insets.top + n` would sit flush
 * against the frame. A floor stands in for the missing inset, the way the splash already
 * floors its bottom at the design's 34px. Inert on any device with a notch.
 */
const MIN_TOP_INSET = 24;

export function useTopInset(): number {
  return Math.max(useSafeAreaInsets().top, MIN_TOP_INSET);
}
