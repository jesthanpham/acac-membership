export type CardSnapshot = {
  name: string;
  status: 'active' | 'pending' | 'expired';
  year: string;
  /** Storage path of the approved photo; null means the member has no approved photo. */
  photoPath: string | null;
  /** The approved photo's bytes as a data URL; null if not captured (show a neutral placeholder). */
  photoDataUrl: string | null;
  qrValue: string;
  /** Server minus device clock (ms) at save time, so the clock still ticks right offline. */
  offsetMs: number;
  savedAt: number;
  /** The card's owner was an exec when saved, so a reload can keep exec pages while the profile loads. */
  exec?: boolean;
};

export const SNAPSHOT_KEY = 'acac.card.v1';

export function saveSnapshot(s: CardSnapshot): void {
  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(s));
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
      photoPath: typeof s.photoPath === 'string' ? s.photoPath : null,
      photoDataUrl: typeof s.photoDataUrl === 'string' ? s.photoDataUrl : null,
      qrValue: s.qrValue,
      offsetMs: typeof s.offsetMs === 'number' ? s.offsetMs : 0,
      savedAt: typeof s.savedAt === 'number' ? s.savedAt : 0,
      exec: s.exec === true,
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
