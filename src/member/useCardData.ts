import { useEffect, useMemo, useState } from 'react';
import type { Session } from '@/auth/useSession';
import { loadSnapshot, saveSnapshot, snapshotState, SNAPSHOT_MAX_AGE_MS, type CardSnapshot } from '@/card/cardSnapshot';
import type { MembershipCardProps } from '@/card/MembershipCard';
import { useServerClock } from '@/card/useServerClock';
import { useYearRollover } from '@/card/useYearRollover';
import { useMyMemberships } from '@/data/memberships';
import { photoDataUrl } from '@/data/photos';
import { cardStatus, isPaid } from '@/domain/cardStatus';
import { serverNow } from '@/domain/clock';
import { membershipYear } from '@/domain/membershipYear';
import { encodeMemberQr } from '@/domain/qr';
import { isExecRole } from '@/domain/roles';
import { reportFailure } from '@/report/reportFailure';
import type { MembershipDoc } from '@/types';
import { useOnResume } from '@/ui/useOnResume';
import { useOnline } from './useOnline';

/** With no answer at all after this long, say so. The card still appears if the answer comes later. */
export const NO_ANSWER_MS = 20_000;
/** With a connection, the server gets this long to answer before the saved copy is called offline or out of date. */
export const CHECKING_MS = 5000;
/** A photo that did not download is tried again after this long, then twice that, and so on. */
export const PHOTO_RETRY_MS = 3000;
const PHOTO_RETRY_MAX_MS = 60_000;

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
  // An expired card is about the last year they paid for, not the one going on now.
  const cardYear = liveStatus === 'expired' && memberships ? memberships.filter(isPaid).reduce((last, m) => (m.year > last ? m.year : last), '') : year;
  const photoPath = user?.photoPath ?? null;
  const savedBytes = snapshot && snapshot.photoPath === photoPath ? snapshot.photoDataUrl : null;
  const fetched = usePhotoBytes(savedBytes ? null : photoPath);
  const photoBytes = photoPath ? (savedBytes ?? fetched.data) : null;

  // When the server last vouched for the live records, by this device's clock.
  const deviceMs = now.getTime() - offsetMs;
  const [checked, setChecked] = useState<{ answer: MembershipDoc[]; at: number } | null>(null);
  if (confirmed && confirmed !== checked?.answer) setChecked({ answer: confirmed, at: deviceMs });
  const checkedAt = checked?.at ?? null;

  const name = user?.name;
  const memberNo = user?.memberNo ?? null;
  const exec = isExecRole(user?.role);
  const owner = user?.role === 'owner';
  useEffect(() => {
    if (checkedAt === null || !liveStatus || !name || !qrValue) return;
    saveSnapshot({ name, status: liveStatus, year: cardYear, memberNo, photoPath, photoDataUrl: photoBytes, qrValue, offsetMs, savedAt: checkedAt, exec, owner });
  }, [checkedAt, liveStatus, name, cardYear, memberNo, photoPath, photoBytes, qrValue, offsetMs, exec, owner]);

  // Set while what is on screen is an older answer: the saved copy, or live records since the connection dropped.
  const oldSince = live ? (fromCache ? checkedAt : null) : (snapshot?.savedAt ?? null);
  useRenderWhenStale(oldSince);
  const stale = oldSince !== null && snapshotState({ savedAt: oldSince }, deviceMs) === 'stale';

  const online = useOnline();
  const checkedLong = usePassed(CHECKING_MS);
  const waitedLong = usePassed(NO_ANSWER_MS);
  const broken = listStatus === 'error' || sessionStatus === 'error';
  /** Just opened, so nothing is known yet about whether the saved copy still holds. */
  const checking = checkedAt === null && online && !checkedLong && !broken;

  const card = useMemo((): MembershipCardProps | null => {
    if (!qrValue) return null;
    if (checking && stale) return null;
    const offlineSince = oldSince ? new Date(oldSince + offsetMs) : null;
    if (liveStatus && name) {
      return { name, memberNo, status: stale ? 'stale' : liveStatus, year: cardYear, photoUri: photoBytes, photoPending: !photoPath, photoFailed: fetched.failed, qrValue, offsetMs, offlineSince, checking };
    }
    if (!snapshot) return null;
    // A saved "active" from a past year is not active any more.
    const saved = snapshot.status === 'active' && snapshot.year !== year ? 'expired' : snapshot.status;
    return {
      name: snapshot.name,
      memberNo: snapshot.memberNo,
      status: stale ? 'stale' : saved,
      year: snapshot.year,
      photoUri: snapshot.photoDataUrl,
      photoPending: !snapshot.photoPath,
      photoFailed: !checking && !!snapshot.photoPath && !snapshot.photoDataUrl,
      qrValue,
      offsetMs,
      offlineSince,
      checking,
    };
  }, [qrValue, oldSince, offsetMs, liveStatus, name, memberNo, stale, year, cardYear, photoBytes, photoPath, fetched.failed, snapshot, checking]);

  const failed = !card && (broken || !online || waitedLong);

  return { card, liveStatus, confirmed, failed };
}

/** True once `ms` have gone by since the screen opened. */
function usePassed(ms: number): boolean {
  const [passed, setPassed] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setPassed(true), ms);
    return () => clearTimeout(t);
  }, [ms]);
  return passed;
}

/** The approved photo's bytes. A failed read is tried again, less and less often, and each time the app comes back. */
function usePhotoBytes(path: string | null): { data: string | null; failed: boolean } {
  const [got, setGot] = useState<{ path: string; data: string } | null>(null);
  const [failure, setFailure] = useState<{ path: string; count: number } | null>(null);
  const [tries, setTries] = useState(0);
  const have = !!path && got?.path === path;
  const failures = path && failure?.path === path ? failure.count : 0;
  useOnResume(() => {
    if (path && !have) setTries((n) => n + 1);
  });
  useEffect(() => {
    if (!path || have) return;
    let wanted = true;
    photoDataUrl(path).then(
      (data) => wanted && setGot({ path, data }),
      (e) => {
        reportFailure('cardPhoto', e);
        if (wanted) setFailure((f) => ({ path, count: f?.path === path ? f.count + 1 : 1 }));
      },
    );
    return () => {
      wanted = false;
    };
  }, [path, have, tries]);
  useEffect(() => {
    if (!failures || have) return;
    const t = setTimeout(() => setTries((n) => n + 1), Math.min(PHOTO_RETRY_MS * 2 ** (failures - 1), PHOTO_RETRY_MAX_MS));
    return () => clearTimeout(t);
  }, [failures, have]);
  return { data: have ? got.data : null, failed: failures > 0 && !have };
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
