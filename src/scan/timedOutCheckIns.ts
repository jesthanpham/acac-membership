import { serverDate } from '@/domain/serverClock';

/**
 * A check-in that timed out (or failed) may still have been saved. These remember who that happened to, so a
 * rescan isn't reported as somebody reusing a card. Kept outside the screen so leaving the scanner and coming
 * back doesn't forget; a page reload does. All times are on the server's clock, as the saved check-ins are.
 */

/** Allowed difference between our idea of the server's clock and the server's. */
const CLOCK_SKEW_MS = 2 * 60_000;
/** After this long, whoever shows the card is more likely a second person than the one still at the door. */
export const UNCONFIRMED_TTL_MS = 5 * 60_000;

/** When the first unconfirmed attempt started, by event and member. */
const unconfirmed = new Map<string, number>();
/** Check-ins an exec has already been shown on this phone: another scan of these is a real duplicate. */
const seen = new Set<string>();

const key = (eventId: string, uid: string) => `${eventId}/${uid}`;

function startOf(k: string, now: number): number | undefined {
  const startedAt = unconfirmed.get(k);
  if (startedAt !== undefined && now - startedAt >= UNCONFIRMED_TTL_MS) {
    unconfirmed.delete(k);
    return undefined;
  }
  return startedAt;
}

/** `startedAt` is serverDate().getTime() from just before the attempt. */
export function rememberUnconfirmed(eventId: string, uid: string, startedAt: number): void {
  const k = key(eventId, uid);
  if (!seen.has(k) && startOf(k, startedAt) === undefined) unconfirmed.set(k, startedAt);
}

export function markSeen(eventId: string, uid: string): void {
  const k = key(eventId, uid);
  seen.add(k);
  unconfirmed.delete(k);
}

/** Their check-in was undone, so what this phone remembers about the old one no longer holds. */
export function forgetCheckIn(eventId: string, uid: string): void {
  const k = key(eventId, uid);
  seen.delete(k);
  unconfirmed.delete(k);
}

/** True if a check-in first saved at `firstScannedAt` is probably our own unconfirmed attempt. */
export function isOwnUnconfirmed(eventId: string, uid: string, firstScannedAt?: Date): boolean {
  const startedAt = startOf(key(eventId, uid), serverDate().getTime());
  if (startedAt === undefined) return false;
  return !firstScannedAt || firstScannedAt.getTime() >= startedAt - CLOCK_SKEW_MS;
}

/** isOwnUnconfirmed that also checks the saved check-in was made by this exec, not by one at another door. */
export function isOwnRetry(
  eventId: string,
  uid: string,
  scan: { firstScannedAt?: Date; scannedBy: string | undefined; execUid: string | null },
): boolean {
  return !!scan.execUid && scan.scannedBy === scan.execUid && isOwnUnconfirmed(eventId, uid, scan.firstScannedAt);
}

/** For tests. */
export function resetTimedOutCheckIns(): void {
  unconfirmed.clear();
  seen.clear();
}
