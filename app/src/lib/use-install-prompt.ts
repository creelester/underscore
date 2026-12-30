import { useCallback, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

/**
 * Whether to offer installing the web app to the home screen, and how. Chromium fires
 * `beforeinstallprompt` and lets us open the real dialog; iOS fires nothing and has no
 * install API at all, so there the only honest answer is to say where the control lives.
 *
 * A module-level store rather than per-component state: `beforeinstallprompt` fires once
 * and often before React has mounted, so the listener has to be attached at import.
 */

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

/** 'ios': tell them about Share. 'available': we can open the browser's own dialog. */
export type InstallState = 'hidden' | 'ios' | 'available';

const KEY = 'underscore.install-dismissed';

let state: InstallState = 'hidden';
let promptEvent: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function set(next: InstallState) {
  if (next === state) return;
  state = next;
  listeners.forEach((listener) => listener());
}

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

function isInstalled(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** iPadOS calls itself a Mac, so touch points are what tell it from a desktop. */
function isIos(): boolean {
  const { userAgent, maxTouchPoints } = window.navigator;
  return /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

// Guarded on `window` as well as the platform: the web export pre-renders in Node.
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  if (!isInstalled() && !readDismissed()) {
    window.addEventListener('beforeinstallprompt', (incoming) => {
      // Prevented so Chromium's own infobar makes way for the control in Settings.
      incoming.preventDefault();
      promptEvent = incoming as BeforeInstallPromptEvent;
      set('available');
    });
    window.addEventListener('appinstalled', () => set('hidden'));
    if (isIos()) set('ios');
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = () => state;
/** Nothing is installable in Node, and this keeps the hint out of the static HTML. */
const getServerSnapshot = (): InstallState => 'hidden';

export function useInstallPrompt() {
  const current = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const install = useCallback(async () => {
    if (!promptEvent) return;
    await promptEvent.prompt();
    // A declined prompt cannot be reopened with the same event, so the hint goes either way.
    await promptEvent.userChoice;
    promptEvent = null;
    set('hidden');
  }, []);

  const dismiss = useCallback(() => {
    try {
      window.localStorage.setItem(KEY, '1');
    } catch {
      // Unpersisted, it stays gone until the next load.
    }
    set('hidden');
  }, []);

  return { state: current, install, dismiss };
}
