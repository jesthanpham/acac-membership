import { useEffect, useSyncExternalStore } from 'react';
import { fetchServerTime } from '@/data/memberships';
import { askServerTime, onServerOffset, serverOffset } from '@/domain/serverClock';
import { reportFailure } from '@/report/reportFailure';
import { useOnResume } from '@/ui/useOnResume';

const RETRY_BASE_MS = 2000;
const RETRY_MAX_MS = 5 * 60_000;
/** One missed answer is just a slow connection. This many in a row (about 15 seconds) may be the function itself. */
const REPORT_AFTER = 4;

// Shared by every screen that uses the clock, so the server is asked once and not once per screen.
let users = 0;
let failures = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let answer: Promise<number> | null = null;

function ask(): void {
  clearTimeout(timer);
  if (users === 0) return;
  const asked = askServerTime(fetchServerTime);
  if (asked === answer) return; // still waiting for the same answer
  answer = asked;
  asked.then(
    () => {
      failures = 0;
    },
    (e) => {
      // Offline or server down: keep the last offset and try again.
      if (users === 0) return;
      clearTimeout(timer);
      timer = setTimeout(ask, Math.min(RETRY_BASE_MS * 2 ** failures, RETRY_MAX_MS));
      failures++;
      if (failures === REPORT_AFTER) reportFailure('serverClock', e);
    },
  );
}

/**
 * Server-minus-device offset in ms. Follows the cached value (which may arrive after mount) until the server
 * answers; the server's latest answer then wins. Asks on mount and whenever the app comes back, since the device
 * clock may have been changed meanwhile, and retries a failure. serverDate() uses the same offset.
 */
export function useServerClock(cachedOffsetMs = 0): number {
  const known = useSyncExternalStore(onServerOffset, serverOffset, serverOffset);

  useEffect(() => {
    users++;
    // A screen that opens later uses the answer the others already have.
    if (users === 1 || serverOffset() === null) ask();
    return () => {
      users--;
      if (users > 0) return;
      clearTimeout(timer);
      failures = 0;
    };
  }, []);

  useOnResume(() => {
    failures = 0;
    ask();
  });

  return known ?? cachedOffsetMs;
}
