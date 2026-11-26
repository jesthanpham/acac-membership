import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

/**
 * Call `cb` whenever the app comes back to the foreground: AppState 'active' (native foreground; on the web,
 * react-native-web reports visibilitychange -> visible this way) and, on the web, window focus.
 */
export function useOnResume(cb: () => void): void {
  const latest = useRef(cb);
  useEffect(() => {
    latest.current = cb;
  });
  useEffect(() => {
    const fire = () => latest.current();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') fire();
    });
    const w = typeof window !== 'undefined' && typeof window.addEventListener === 'function' ? window : null;
    w?.addEventListener('focus', fire);
    return () => {
      sub.remove();
      w?.removeEventListener('focus', fire);
    };
  }, []);
}
