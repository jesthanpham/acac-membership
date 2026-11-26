import { useEffect, useState } from 'react';
import { fetchServerTime } from '@/data/memberships';
import { clockOffset } from '@/domain/clock';

/** Server-minus-device offset in ms. Starts from the cached value, refreshed once on mount if reachable. */
export function useServerClock(cachedOffsetMs = 0): number {
  const [offset, setOffset] = useState(cachedOffsetMs);

  useEffect(() => {
    let cancelled = false;
    const sentAt = Date.now();
    fetchServerTime()
      .then((serverMs) => {
        if (!cancelled) setOffset(clockOffset(serverMs, sentAt, Date.now()));
      })
      .catch(() => {
        // Offline or server down: keep the cached offset.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return offset;
}
