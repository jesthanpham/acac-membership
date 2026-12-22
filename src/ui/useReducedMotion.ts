import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** The system's "reduce motion" setting. True until known, so nothing moves before we have the answer. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let live = true;
    Promise.resolve(AccessibilityInfo.isReduceMotionEnabled?.())
      .then((r) => live && setReduced(!!r))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (r) => setReduced(!!r));
    return () => {
      live = false;
      sub?.remove();
    };
  }, []);
  return reduced;
}
