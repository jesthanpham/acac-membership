import { collection, getCountFromServer } from 'firebase/firestore';
import { useCallback, useEffect, useRef, useState } from 'react';
import { db } from '@/firebase';
import { reportFailure } from '@/report/reportFailure';

/** How often to pick up check-ins made at other doors. */
export const COUNT_EVERY_MS = 30_000;

/**
 * How many members are checked in. Asks the server only for the number, which is far cheaper than listening to every
 * check-in. `count` is null until known; if a refresh fails the last number stays. Call `refresh` after a check-in.
 */
export function useCheckInCount(eventId: string): { count: number | null; refresh: () => void } {
  const [state, setState] = useState<{ eventId: string; count: number } | null>(null);
  const latest = useRef<object | null>(null);
  const refresh = useCallback(() => {
    const mine = {};
    latest.current = mine;
    getCountFromServer(collection(db, 'events', eventId, 'checkins')).then(
      (snap) => {
        if (mine === latest.current) setState({ eventId, count: snap.data().count });
      },
      (e) => reportFailure('checkInCount', e),
    );
  }, [eventId]);
  useEffect(() => {
    refresh();
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) refresh();
    }, COUNT_EVERY_MS);
    return () => {
      latest.current = null;
      clearInterval(timer);
    };
  }, [refresh]);
  return { count: state?.eventId === eventId ? state.count : null, refresh };
}
