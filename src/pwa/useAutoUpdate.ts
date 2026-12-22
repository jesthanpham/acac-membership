import { usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';
import { isSigningUp } from '@/auth/signingUp';
import { applyUpdate, useUpdateReady } from './updates';

/** The router writes the new address just after the screen changes; reload once it is there. */
export const SETTLE_MS = 500;

/**
 * Screens that hold no typed text, photo, camera or unsaved write, so a reload there loses nothing.
 * Forms are left out because a photo or file picker hides the page too.
 */
const QUIET = new Set(['/', '/partners', '/welcome', '/members', '/more']);

export const isQuiet = (pathname: string) => QUIET.has(pathname);
export const isDoorScanner = (pathname: string) => /^\/events\/[^/]+\/scan$/.test(pathname);

/**
 * Applies a waiting update when nobody would notice: the page is hidden, or the user moves between two quiet
 * screens. Everywhere else the update bar is the way in. Returns whether to show that bar.
 */
export function useAutoUpdate(): boolean {
  const ready = useUpdateReady();
  const pathname = usePathname();
  const previous = useRef(pathname);

  useEffect(() => {
    const from = previous.current;
    previous.current = pathname;
    if (!ready || from === pathname || !isQuiet(from) || !isQuiet(pathname)) return;
    const t = setTimeout(() => {
      if (!isSigningUp()) applyUpdate();
    }, SETTLE_MS);
    return () => clearTimeout(t);
  }, [ready, pathname]);

  useEffect(() => {
    if (!ready || !isQuiet(pathname) || typeof document === 'undefined') return;
    const applyIfHidden = () => {
      if (document.visibilityState === 'hidden' && !isSigningUp()) applyUpdate();
    };
    applyIfHidden();
    document.addEventListener('visibilitychange', applyIfHidden);
    return () => document.removeEventListener('visibilitychange', applyIfHidden);
  }, [ready, pathname]);

  return ready && !isDoorScanner(pathname);
}
