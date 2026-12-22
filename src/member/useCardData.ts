import { useEffect, useMemo, useState } from 'react';
import type { Session } from '@/auth/useSession';
import { loadSnapshot, saveSnapshot, snapshotState, SNAPSHOT_MAX_AGE_MS, type CardSnapshot } from '@/card/cardSnapshot';
import type { MembershipCardProps } from '@/card/MembershipCard';
import { useServerClock } from '@/card/useServerClock';
import { useYearRollover } from '@/card/useYearRollover';
import { useMyMemberships } from '@/data/memberships';
import { photoDataUrl } from '@/data/photos';
import { cardStatus } from '@/domain/cardStatus';
import { serverNow } from '@/domain/clock';
import { membershipYear } from '@/domain/membershipYear';
import { encodeMemberQr } from '@/domain/qr';
import { isExecRole } from '@/domain/roles';
import type { MembershipDoc } from '@/types';
import { useOnResume } from '@/ui/useOnResume';
import { useOnline } from './useOnline';

/** With no answer at all after this long, say so. The card still appears if the answer comes later. */
export const NO_ANSWER_MS = 20_000;

export type CardData = {
  /** What to draw. Null until something is known about this member. */
  card: MembershipCardProps | null;
  /** The status from the member's own records; null while only the saved copy is known. */
  liveStatus: CardSnapshot['status'] | null;
  /** A new array each time the server confirms the records; null when it hasn't, or not since the connection dropped. */
  confirmed: MembershipDoc[] | null;
  /** There is no card to show, and waiting longer is unlikely to help. */
  failed: boolean;
};

/**
 * The member's card: live records once they arrive, until then the copy saved on this phone. Whatever the server
 * last confirmed is saved for next time.
 */
export function useCardData({ status: sessionStatus, user, uid }: Session): CardData {
  const qrValue = uid ? encodeMemberQr(uid) : null;
  // Re-read when the uid changes: a screen can mount before the session knows it (and sign-out clears it).
  const snapshot = useMemo(() => {
    if (!qrValue) return null;
    const s = loadSnapshot();
    return s && s.qrValue === qrValue ? s : null; // never show someone else's saved card
  }, [qrValue]);
  const { memberships, fromCache, status: listStatus } = useMyMemberships(uid);
  const offsetMs = useServerClock(snapshot?.offsetMs ?? 0);
  useYearRollover(offsetMs); // a card left open must not keep saying Active past September 1

  const live = memberships !== null && user !== null;
  const confirmed = live && !fromCache ? memberships : null;
  const now = serverNow(offsetMs);
  const liveStatus = live ? cardStatus(memberships, now) : null;
  const year = membershipYear(now);
  const photoPath = user?.photoPath ?? null;
  const savedBytes = snapshot && snapshot.photoPath === photoPath ? snapshot.photoDataUrl : null;
  const fetchedBytes = usePhotoBytes(savedBytes ? null : photoPath);
  const photoBytes = photoPath ? (savedBytes ?? fetchedBytes) : null;

  // When the server last vouched for the live records, by this device's clock.
  const deviceMs = now.getTime() - offsetMs;
  const [checked, setChecked] = useState<{ answer: MembershipDoc[]; at: number } | null>(null);
  if (confirmed && confirmed !== checked?.answer) setChecked({ answer: confirmed, at: deviceMs });
  const checkedAt = checked?.at ?? null;

  const name = user?.name;
  const exec = isExecRole(user?.role);
  useEffect(() => {
    if (checkedAt === null || !liveStatus || !name || !qrValue) return;
    saveSnapshot({ name, status: liveStatus, year, photoPath, photoDataUrl: photoBytes, qrValue, offsetMs, savedAt: checkedAt, exec });
  }, [checkedAt, liveStatus, name, year, photoPath, photoBytes, qrValue, offsetMs, exec]);

  // Set while what is on screen is an older answer: the saved copy, or live records since the connection dropped.
  const oldSince = live ? (fromCache ? checkedAt : null) : (snapshot?.savedAt ?? null);
  useRenderWhenStale(oldSince);
  const stale = oldSince !== null && snapshotState({ savedAt: oldSince }, deviceMs) === 'stale';

  const card = useMemo((): MembershipCardProps | null => {
    if (!qrValue) return null;
    const offlineSince = oldSince ? new Date(oldSince + offsetMs) : null;
    if (liveStatus && name) {
      return { name, status: stale ? 'stale' : liveStatus, year, photoUri: photoBytes, photoPending: !photoPath, qrValue, offsetMs, offlineSince };
    }
    if (!snapshot) return null;
    // A saved "active" from a past year is not active any more.
    const saved = snapshot.status === 'active' && snapshot.year !== year ? 'expired' : snapshot.status;
    return {
      name: snapshot.name,
      status: stale ? 'stale' : saved,
      year: snapshot.year,
      photoUri: snapshot.photoDataUrl,
      photoPending: !snapshot.photoPath,
      qrValue,
      offsetMs,
      offlineSince,
    };
  }, [qrValue, oldSince, offsetMs, liveStatus, name, stale, year, photoBytes, photoPath, snapshot]);

  const online = useOnline();
  const [waitedLong, setWaitedLong] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setWaitedLong(true), NO_ANSWER_MS);
    return () => clearTimeout(t);
  }, []);
  const failed = !card && (listStatus === 'error' || sessionStatus === 'error' || !online || waitedLong);

  return { card, liveStatus, confirmed, failed };
}

/** The approved photo's bytes. A failed read is tried again each time the app comes back. */
function usePhotoBytes(path: string | null): string | null {
  const [got, setGot] = useState<{ path: string; data: string } | null>(null);
  const [tries, setTries] = useState(0);
  const have = !!path && got?.path === path;
  useOnResume(() => {
    if (path && !have) setTries((n) => n + 1);
  });
  useEffect(() => {
    if (!path || have) return;
    let wanted = true;
    photoDataUrl(path).then(
      (data) => wanted && setGot({ path, data }),
      (e) => console.warn('could not load the card photo', e),
    );
    return () => {
      wanted = false;
    };
  }, [path, have, tries]);
  return have ? got.data : null;
}

/** Renders again when an answer from `since` (device clock) becomes too old to trust. */
function useRenderWhenStale(since: number | null) {
  const [, render] = useState(0);
  useEffect(() => {
    if (since === null) return;
    const left = since + SNAPSHOT_MAX_AGE_MS + 1000 - Date.now();
    if (left <= 0 || left > 2 * SNAPSHOT_MAX_AGE_MS) return; // already stale, or the clock was turned back
    const t = setTimeout(() => render((n) => n + 1), left);
    return () => clearTimeout(t);
  }, [since]);
}
