import { Platform } from 'react-native';
import { reportFailure } from '../report/reportFailure';
import { watchForUpdates } from './updates';

/**
 * Registers /sw.js (the Workbox app-shell cache) on web production builds only. Skipped in dev and under jest,
 * and when running against the Firebase emulators (a cached shell would hide rebuilds) unless
 * EXPO_PUBLIC_FORCE_SW=1 is set for a manual offline check.
 */
export function registerServiceWorker(): void {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  if (process.env.NODE_ENV !== 'production') return;
  if (process.env.EXPO_PUBLIC_USE_EMULATORS === '1' && process.env.EXPO_PUBLIC_FORCE_SW !== '1') return;
  navigator.serviceWorker.register('/sw.js').then(watchForUpdates).catch((e) => reportFailure('serviceWorker', e));
}
