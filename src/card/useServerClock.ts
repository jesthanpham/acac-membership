import { useEffect, useState } from 'react';
import { fetchServerTime } from '@/data/memberships';
import { clockOffset } from '@/domain/clock';

/**
 * Server-minus-device offset in ms. Follows the cached value (which may arrive after mount) until the
 * server answers once on mount; the server's answer then wins.
 */
export function useServerClock(cachedOffsetMs = 0): number {
  const [fetched, setFetched] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const sentAt = Date.now();
    fetchServerTime()
      .then((serverMs) => {
        if (!cancelled) setFetched(clockOffset(serverMs, sentAt, Date.now()));
      })
      .catch(() => {
        // Offline or server down: keep the cached offset.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return fetched ?? cachedOffsetMs;
}
