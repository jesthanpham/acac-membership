import { useEffect } from 'react';
import { Platform } from 'react-native';

/**
 * Keeps the screen on while `active`. The browser drops the lock whenever the page is hidden, so it is taken
 * again on return. Does nothing where the Screen Wake Lock API is missing or refused (e.g. low battery).
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || Platform.OS !== 'web' || typeof document === 'undefined' || typeof navigator === 'undefined' || !navigator.wakeLock) return;
    let stopped = false;
    let asking = false;
    let lock: WakeLockSentinel | null = null;

    const acquire = async () => {
      if (stopped || asking || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      asking = true;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (stopped) await next.release();
        else lock = next;
      } catch {
        // Refused: the screen dims as usual.
      } finally {
        asking = false;
      }
    };
    const onVisible = () => void acquire();

    void acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisible);
      lock?.release().catch(() => undefined);
    };
  }, [active]);
}
