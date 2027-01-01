export type CardSnapshot = {
  name: string;
  status: 'active' | 'pending' | 'expired';
  year: string;
  /** Null if they have none yet, or the card was saved before there were member numbers. */
  memberNo: number | null;
  /** Storage path of the approved photo; null means the member has no approved photo. */
  photoPath: string | null;
  /** The approved photo's bytes as a data URL; null if not captured (show a neutral placeholder). */
  photoDataUrl: string | null;
  qrValue: string;
  /** Server minus device clock (ms) at save time, so the clock still ticks right offline. */
  offsetMs: number;
  /** Device clock (ms). */
  savedAt: number;
  /** The card's owner was an exec when saved, so a reload can keep exec pages while the profile loads. */
  exec?: boolean;
  /** The same for an owner, who has the More tab too. */
  owner?: boolean;
};

export const SNAPSHOT_KEY = 'acac.card.v1';

/** An offline card older than this may belong to someone whose payment was undone since. */
export const SNAPSHOT_MAX_AGE_MS = 7 * 24 * 60 * 60_000;
/** How far before savedAt the device clock may be before it counts as turned back. */
export const SNAPSHOT_CLOCK_SLACK_MS = 5 * 60_000;

/** Whether a saved card may still be shown as it was saved. Both times are on the device's clock. */
export function snapshotState(snapshot: Pick<CardSnapshot, 'savedAt'>, deviceNowMs: number): 'fresh' | 'stale' {
  const age = deviceNowMs - snapshot.savedAt;
  return age >= -SNAPSHOT_CLOCK_SLACK_MS && age <= SNAPSHOT_MAX_AGE_MS ? 'fresh' : 'stale';
}

/** `next`, with the photo from `prev` if `next` has none yet and it is the same member's same photo. */
export function mergeSnapshot(prev: CardSnapshot | null, next: CardSnapshot): CardSnapshot {
  const samePhoto = prev !== null && prev.qrValue === next.qrValue && next.photoPath !== null && prev.photoPath === next.photoPath;
  return samePhoto && !next.photoDataUrl && prev.photoDataUrl ? { ...next, photoDataUrl: prev.photoDataUrl } : next;
}

/** Save the card for offline use. A photo already saved is kept while the new copy of it has not loaded. */
export function saveSnapshot(s: CardSnapshot): void {
  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(mergeSnapshot(loadSnapshot(), s)));
  } catch {
    // Storage unavailable or full: the card just won't be available offline.
  }
}

export function loadSnapshot(): CardSnapshot | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<CardSnapshot> | null;
    if (!s || typeof s.name !== 'string' || typeof s.qrValue !== 'string' || typeof s.year !== 'string') return null;
    if (s.status !== 'active' && s.status !== 'pending' && s.status !== 'expired') return null;
    return {
      name: s.name,
      status: s.status,
      year: s.year,
      memberNo: typeof s.memberNo === 'number' ? s.memberNo : null,
      photoPath: typeof s.photoPath === 'string' ? s.photoPath : null,
      photoDataUrl: typeof s.photoDataUrl === 'string' ? s.photoDataUrl : null,
      qrValue: s.qrValue,
      offsetMs: typeof s.offsetMs === 'number' ? s.offsetMs : 0,
      savedAt: typeof s.savedAt === 'number' ? s.savedAt : 0,
      exec: s.exec === true,
      owner: s.owner === true,
    };
  } catch {
    return null;
  }
}

export function clearSnapshot(): void {
  try {
    localStorage.removeItem(SNAPSHOT_KEY);
  } catch {
    // ignore
  }
}
