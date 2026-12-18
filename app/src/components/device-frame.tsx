import { type ReactNode, useEffect } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

import { DEVICE_FRAME, PALETTE, SPLASH } from '@/lib/theme';
import { useTheme } from '@/lib/use-theme';
import { ViewportSizeContext } from '@/lib/use-viewport-size';

const OUTER_WIDTH = DEVICE_FRAME.width + DEVICE_FRAME.bezel * 2;
const OUTER_HEIGHT = DEVICE_FRAME.height + DEVICE_FRAME.bezel * 2;

/**
 * Ours, not the design's: on a wide browser the mobile layout would stretch across the
 * viewport, so the app is shown as a phone standing on a page instead. Native and narrow
 * web get their children back untouched — this is web presentation, not part of the app.
 *
 * A window too short for the handset scales it down rather than shortening it, the way a
 * simulator's zoom does. The app therefore always lays out at the one size it is drawn
 * for; a shorter screen would be a geometry no real phone has, and screens that fit a
 * handset would start overflowing.
 */
export function DeviceFrame({ children }: { children: ReactNode }) {
  const { scheme, shadows } = useTheme();
  const { width, height } = useWindowDimensions();

  // Hands over from the first-paint rules in `global.css`, which stand in for this
  // component until the bundle boots. Runs on mount whether or not the frame is drawn:
  // once React owns the layout, those rules must stop applying at any width.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    document.documentElement.setAttribute('data-frame-ready', '');
  }, []);

  const framed =
    Platform.OS === 'web' &&
    width >= DEVICE_FRAME.minWindowWidth &&
    height >= DEVICE_FRAME.minWindowHeight;

  if (!framed) return <>{children}</>;

  const margin = DEVICE_FRAME.margin * 2;
  const scale = Math.min(
    1,
    (width - margin) / OUTER_WIDTH,
    (height - margin) / OUTER_HEIGHT,
  );

  return (
    <View style={[styles.page, { backgroundColor: SPLASH[scheme].ground }]}>
      {/* Scaling leaves the unscaled box in the layout, which the page clips. */}
      <View style={[styles.body, { boxShadow: shadows.tertiary, transform: [{ scale }] }]}>
        <View style={styles.screen}>
          <ViewportSizeContext.Provider value={SCREEN_SIZE}>
            {children}
          </ViewportSizeContext.Provider>
        </View>
      </View>
    </View>
  );
}

const SCREEN_SIZE = { width: DEVICE_FRAME.width, height: DEVICE_FRAME.height };

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  body: {
    padding: DEVICE_FRAME.bezel,
    borderRadius: DEVICE_FRAME.radius,
    // The handset's body reads as one object against either ground, so it does not follow
    // the colour scheme.
    backgroundColor: PALETTE.plum950,
  },
  screen: {
    width: DEVICE_FRAME.width,
    height: DEVICE_FRAME.height,
    borderRadius: DEVICE_FRAME.radius - DEVICE_FRAME.bezel,
    overflow: 'hidden',
  },
});
