import { useEffect, useState } from 'react';
import { useOnResume } from '@/ui/useOnResume';

/** Per app open: members whose imported-list claim already returned, and ones currently in flight. */
export const claimedFor = new Set<string>();
export const claiming = new Set<string>();

/** An exec may add the member to the list while they stand there with the card open, so "not on the list" expires. */
export const CLAIM_RETRY_MS = 60_000;

/**
 * Counts up when it is time to ask about the imported list again: every minute, and each time the app comes back.
 * Forgets the last answer first, so an effect that depends on the count and checks claimedFor asks again.
 * Pass enabled = false once the member is active.
 */
export function useClaimRetry(uid: string | null, enabled: boolean): number {
  const [count, setCount] = useState(0);
  const again = () => {
    if (!uid || !enabled) return;
    claimedFor.delete(uid);
    setCount((n) => n + 1);
  };
  useOnResume(again);
  useEffect(() => {
    if (!uid || !enabled) return;
    const t = setInterval(() => {
      claimedFor.delete(uid);
      setCount((n) => n + 1);
    }, CLAIM_RETRY_MS);
    return () => clearInterval(t);
  }, [uid, enabled]);
  return count;
}
