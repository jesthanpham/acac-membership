import { useCallback, useEffect, useState } from 'react';
import { serverNow } from '@/domain/clock';
import { membershipYear } from '@/domain/membershipYear';
import { useOnResume } from '@/ui/useOnResume';

/** The longest delay setTimeout takes (about 24.8 days); anything longer fires at once. */
const MAX_DELAY_MS = 2 ** 31 - 1;
const RETRY_MS = 60_000;

/** How long to sleep before the membership year could have changed, in one setTimeout-sized step. */
function msToNextCheck(now: Date): number {
  const startYear = Number(membershipYear(now).slice(0, 4));
  // Sept 1, 00:00 in Toronto is 04:00 UTC (daylight time).
  const left = Date.UTC(startYear + 1, 8, 1, 4) - now.getTime();
  // membershipYear decides when the year really changes. If it disagrees, look again in a minute, never in a loop.
  return left > 0 ? Math.min(Math.ceil(left), MAX_DELAY_MS) : RETRY_MS;
}

/**
 * Re-renders the caller when the membership year may have changed: at the boundary on the server's clock, and
 * whenever the app comes back (a suspended phone's timers stop, so the one set before is out of date).
 * The caller works out the year and status from the clock as it renders.
 */
export function useYearRollover(offsetMs: number): void {
  const [checks, setChecks] = useState(0);
  const check = useCallback(() => setChecks((n) => n + 1), []);
  useOnResume(check);
  useEffect(() => {
    const t = setTimeout(check, msToNextCheck(serverNow(offsetMs)));
    return () => clearTimeout(t);
  }, [offsetMs, checks, check]);
}
