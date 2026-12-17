import { createContext, useContext } from 'react';
import { useWindowDimensions } from 'react-native';

export type ViewportSize = { width: number; height: number };

/**
 * The box the app is laid out in, which is the window everywhere except inside the web
 * device frame — there the app is narrower than its page, so artwork measured against
 * the window is drawn to the wrong box and a pager stepping by window width overshoots
 * every page.
 *
 * A context rather than a measured ref on each consumer: the frame already knows its own
 * size, and four components re-measuring the same box would disagree mid-resize.
 */
export const ViewportSizeContext = createContext<ViewportSize | undefined>(undefined);

export function useViewportSize(): ViewportSize {
  const framed = useContext(ViewportSizeContext);
  // Read unconditionally — a hook cannot be skipped, and the unframed case still has to
  // re-render on resize.
  const windowSize = useWindowDimensions();
  return framed ?? windowSize;
}
