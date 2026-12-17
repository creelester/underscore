import { Portal } from '@rn-primitives/portal';
import { useEffect, useId, type ReactNode } from 'react';
import { Modal, Platform, Pressable, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MOTION } from '@/lib/theme';

/**
 * The bottom sheet every playlist action opens on: scrim, panel, grabber, and the
 * design's `us-rise` enter.
 *
 * An overlay rather than an expo-router `formSheet`, which renders as a plain stack route
 * on web — and the e2e suite drives the web build. The design's own prototype treats
 * these as overlays on the screen beneath, not as destinations, so nothing is lost.
 *
 * Web goes through a portal and native keeps `Modal`. react-native-web's `Modal` portals
 * to the document root, which escapes the device frame and covers the whole page; `Modal`
 * is also what gives native its hardware-back dismissal and focus trapping, so replacing
 * it on both would trade one bug for another.
 */

const IS_WEB = Platform.OS === 'web';

/** The design's `us-rise` travel. */
const TRAVEL = 24;
const RISE_MS = 240;

/** The design's sheet corner, which is not one of the radius tokens. */
const CORNER = 24;

export function Sheet({
  isOpen,
  onClose,
  children,
  label,
}: {
  isOpen: boolean;
  onClose: () => void;
  children: ReactNode;
  /** Names the sheet for assistive tech — the panel itself is only a shape. */
  label: string;
}) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);
  // Per instance: a portal name is a key, and two sheets sharing one would replace
  // each other.
  const portalName = useId();

  useEffect(() => {
    progress.set(
      withTiming(isOpen ? 1 : 0, {
        duration: reduceMotion ? 0 : RISE_MS,
        easing: Easing.bezier(...MOTION.easeStandard),
      })
    );
  }, [isOpen, progress, reduceMotion]);

  // Layout lives inside the animated style: Reanimated 4 drops the static half of
  // `style={[layout, animated]}`, which here would leave the panel unpositioned.
  const rise = useAnimatedStyle(() => ({
    width: '100%',
    transform: [{ translateY: (1 - progress.get()) * TRAVEL }],
  }));

  // Filling its parent rides inside the worklet for the same reason the panel's layout
  // does. The portal renders into an absolute host, where `flex: 1` has nothing to fill.
  const scrim = useAnimatedStyle(() => ({
    ...(IS_WEB
      ? ({ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const)
      : ({ flex: 1 } as const)),
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(8,3,12,0.6)',
    opacity: progress.get(),
  }));

  const body = (
    <Animated.View style={scrim}>
      {/* The scrim dismisses; the panel above it swallows the press. */}
      <Pressable className="flex-1" onPress={onClose} accessibilityLabel="Dismiss" />

      <Animated.View style={rise}>
        <View
          accessibilityViewIsModal
          aria-label={label}
          className="border-border bg-surface border-t px-screen"
          style={{
            borderTopLeftRadius: CORNER,
            borderTopRightRadius: CORNER,
            paddingTop: 20,
            paddingBottom: Math.max(insets.bottom, 26),
          }}>
          <View className="bg-border-strong mb-3.5 h-1 w-10 self-center rounded-pill" />
          {children}
        </View>
      </Animated.View>
    </Animated.View>
  );

  if (IS_WEB) {
    // Unmounted when closed, matching `Modal`'s own behaviour: `animationType="none"`
    // already hides it before the exit timing could play.
    return isOpen ? <Portal name={portalName}>{body}</Portal> : null;
  }

  return (
    <Modal
      visible={isOpen}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}>
      {body}
    </Modal>
  );
}
