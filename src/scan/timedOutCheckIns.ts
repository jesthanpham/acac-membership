/**
 * A check-in that timed out (or failed) may still have been saved. These remember who that happened to, so a
 * rescan isn't reported as somebody reusing a card. Kept outside the screen so leaving the scanner and coming
 * back doesn't forget; a page reload does.
 */

/** Allowed difference between this phone's clock and the server's. */
const CLOCK_SKEW_MS = 2 * 60_000;

/** When the first unconfirmed attempt started, by event and member. */
const unconfirmed = new Map<string, number>();
/** Check-ins an exec has already been shown on this phone: another scan of these is a real duplicate. */
const seen = new Set<string>();

const key = (eventId: string, uid: string) => `${eventId}/${uid}`;

export function rememberUnconfirmed(eventId: string, uid: string, startedAt: number): void {
  const k = key(eventId, uid);
  if (!seen.has(k) && !unconfirmed.has(k)) unconfirmed.set(k, startedAt);
}

export function markSeen(eventId: string, uid: string): void {
  const k = key(eventId, uid);
  seen.add(k);
  unconfirmed.delete(k);
}

/** True if a check-in first saved at `firstScannedAt` is probably our own unconfirmed attempt. */
export function isOwnUnconfirmed(eventId: string, uid: string, firstScannedAt?: Date): boolean {
  const startedAt = unconfirmed.get(key(eventId, uid));
  if (startedAt === undefined) return false;
  return !firstScannedAt || firstScannedAt.getTime() >= startedAt - CLOCK_SKEW_MS;
}

/** For tests. */
export function resetTimedOutCheckIns(): void {
  unconfirmed.clear();
  seen.clear();
}
