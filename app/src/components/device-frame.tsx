import { type ReactNode } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

import { DEVICE_FRAME, PALETTE, SPLASH } from '@/lib/theme';
import { useTheme } from '@/lib/use-theme';
import { ViewportSizeContext } from '@/lib/use-viewport-size';

/**
 * Ours, not the design's: on a wide browser the mobile layout would stretch across the
 * viewport, so the app is shown as a phone standing on a page instead. Native and narrow
 * web get their children back untouched — this is web presentation, not part of the app.
 *
 * The screen box publishes its own size, because every piece of artwork inside measures
 * against the viewport and the window is no longer that.
 */
export function DeviceFrame({ children }: { children: ReactNode }) {
  const { scheme, shadows } = useTheme();
  const { width, height } = useWindowDimensions();

  const framed =
    Platform.OS === 'web' &&
    width >= DEVICE_FRAME.minWindowWidth &&
    height >= DEVICE_FRAME.minWindowHeight;

  if (!framed) return <>{children}</>;

  // Short windows get a shorter handset rather than one cropped by the page.
  const screenHeight = Math.min(DEVICE_FRAME.height, height - DEVICE_FRAME.margin * 2);

  return (
    <View style={[styles.page, { backgroundColor: SPLASH[scheme].ground }]}>
      <View style={[styles.body, { boxShadow: shadows.tertiary }]}>
        <View style={[styles.screen, { height: screenHeight }]}>
          <ViewportSizeContext.Provider
            value={{ width: DEVICE_FRAME.width, height: screenHeight }}>
            {children}
          </ViewportSizeContext.Provider>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  body: {
    padding: DEVICE_FRAME.bezel,
    borderRadius: DEVICE_FRAME.radius,
    // The handset's body reads as one object against either ground, so it does not follow
    // the colour scheme.
    backgroundColor: PALETTE.plum950,
  },
  screen: {
    width: DEVICE_FRAME.width,
    borderRadius: DEVICE_FRAME.radius - DEVICE_FRAME.bezel,
    overflow: 'hidden',
  },
});
