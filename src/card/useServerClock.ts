import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchServerTime } from '@/data/memberships';
import { clockOffset } from '@/domain/clock';
import { setServerOffset } from '@/domain/serverClock';
import { useOnResume } from '@/ui/useOnResume';

const RETRY_BASE_MS = 2000;
const RETRY_MAX_MS = 5 * 60_000;
/** The offset assumes the server answered halfway. A slower answer (say, the phone slept meanwhile) is no use. */
const MAX_ROUND_TRIP_MS = 20_000;

/**
 * Server-minus-device offset in ms. Follows the cached value (which may arrive after mount) until the server
 * answers; the server's latest answer then wins. Asks on mount and whenever the app comes back, since the device
 * clock may have been changed meanwhile, and retries a failure. Also sets the offset serverDate() uses.
 */
export function useServerClock(cachedOffsetMs = 0): number {
  const [fetched, setFetched] = useState<number | null>(null);
  const live = useRef(false);
  const asking = useRef(false);
  const failures = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latestAsk = useRef(() => {});

  const ask = useCallback(() => {
    clearTimeout(timer.current);
    if (asking.current || !live.current) return;
    asking.current = true;
    const sentAt = Date.now();
    fetchServerTime()
      .then((serverMs) => {
        const receivedAt = Date.now();
        if (receivedAt - sentAt > MAX_ROUND_TRIP_MS || receivedAt < sentAt) throw new Error('slow answer');
        const offset = clockOffset(serverMs, sentAt, receivedAt);
        failures.current = 0;
        setServerOffset(offset);
        if (live.current) setFetched(offset);
      })
      .catch(() => {
        // Offline or server down: keep the last offset and try again.
        if (!live.current) return;
        timer.current = setTimeout(() => latestAsk.current(), Math.min(RETRY_BASE_MS * 2 ** failures.current, RETRY_MAX_MS));
        failures.current++;
      })
      .finally(() => {
        asking.current = false;
      });
  }, []);

  useEffect(() => {
    latestAsk.current = ask;
    live.current = true;
    ask();
    return () => {
      live.current = false;
      clearTimeout(timer.current);
    };
  }, [ask]);

  useOnResume(() => {
    failures.current = 0;
    ask();
  });

  return fetched ?? cachedOffsetMs;
}
