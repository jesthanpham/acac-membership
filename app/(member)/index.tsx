import { type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { authErrorMessage } from '@/auth/errorMessages';
import { isEmailVerified, refreshEmailVerified, resendVerificationEmail } from '@/auth/emailVerification';
import { signOutNow, useSession } from '@/auth/useSession';
import { loadSnapshot, saveSnapshot } from '@/card/cardSnapshot';
import { claimedFor, claiming } from '@/card/claimState';
import { MembershipCard } from '@/card/MembershipCard';
import { useServerClock } from '@/card/useServerClock';
import { useYearRollover } from '@/card/useYearRollover';
import { claimImport, watchMyMemberships, type ClaimResult } from '@/data/memberships';
import { photoDownloadUrl, urlToDataUrl } from '@/data/photos';
import { serverNow } from '@/domain/clock';
import { cardStatus } from '@/domain/cardStatus';
import { membershipYear } from '@/domain/membershipYear';
import { encodeMemberQr } from '@/domain/qr';
import { AddToHomeScreen } from '@/pwa/AddToHomeScreen';
import type { MembershipDoc } from '@/types';
import { Button } from '@/ui/form';
import { Notice, ScrollPage, TextButton, TextLink, useWide } from '@/ui/kit';
import { color, space, type, width } from '@/ui/theme';
import { useOnResume } from '@/ui/useOnResume';

const NO_CARD_MS = 5000;
const RESEND_WAIT_MS = 60_000;

/** A claim answer that will not change by asking again during this open. 'not-verified' and errors will. */
const claimSettled = (r: ClaimResult) => r.claimed || r.reason === 'not-on-list' || r.reason === 'already-claimed';

export default function MemberHome() {
  const { user, uid } = useSession();
  const qrValue = uid ? encodeMemberQr(uid) : null;
  // Re-read when the uid changes: a screen can mount before the session knows it (and sign-out clears it).
  const snapshot = useMemo(() => {
    if (!qrValue) return null;
    const s = loadSnapshot();
    return s && s.qrValue === qrValue ? s : null; // never show someone else's cached card
  }, [qrValue]);
  const [memberships, setMemberships] = useState<MembershipDoc[] | null>(null);
  const [photo, setPhoto] = useState<{ path: string; liveUrl: string | null; dataUrl: string | null } | null>(null);
  const [serverTick, setServerTick] = useState(0);
  const [slow, setSlow] = useState(false);
  const offsetMs = useServerClock(snapshot?.offsetMs ?? 0);
  useYearRollover(offsetMs); // a card left open must not keep saying ACTIVE past September 1

  useEffect(() => {
    if (!uid) return;
    return watchMyMemberships(uid, (m, fromCache) => {
      setMemberships(m);
      if (!fromCache) setServerTick((t) => t + 1);
    });
  }, [uid]);

  useEffect(() => {
    const t = setTimeout(() => setSlow(true), NO_CARD_MS);
    return () => clearTimeout(t);
  }, []);

  const photoPath = user?.photoPath ?? null;
  useEffect(() => {
    if (!photoPath) return;
    let live = true;
    (async () => {
      try {
        const url = await photoDownloadUrl(photoPath);
        if (!live) return;
        setPhoto({ path: photoPath, liveUrl: url, dataUrl: null });
        const data = await urlToDataUrl(url);
        if (live) setPhoto({ path: photoPath, liveUrl: url, dataUrl: data });
      } catch {
        // Offline: the snapshot photo (if any) stays on screen.
      }
    })();
    return () => {
      live = false;
    };
  }, [photoPath]);
  const current = photo && photo.path === photoPath ? photo : null;
  const liveUrl = current?.liveUrl ?? null;
  const dataUrl = current?.dataUrl ?? null;

  const live = memberships !== null && user !== null;
  const year = live ? membershipYear(serverNow(offsetMs)) : snapshot?.year;
  // A cached "active" card from a past year must not keep saying ACTIVE offline.
  const snapshotStatus =
    snapshot?.status === 'active' && snapshot.year !== membershipYear(serverNow(offsetMs)) ? 'expired' : snapshot?.status;
  const status = live ? cardStatus(memberships, serverNow(offsetMs)) : snapshotStatus;
  const name = live ? user.name : snapshot?.name;
  // The saved bytes are only trusted for the same approved photo.
  const snapshotBytes = snapshot && snapshot.photoPath === photoPath ? snapshot.photoDataUrl : null;
  const photoDataUrl = photoPath ? (dataUrl ?? snapshotBytes) : null;
  // Prefer bytes already in hand over the network URL; the URL is only a fallback.
  const photoUri = live ? (photoPath ? (photoDataUrl ?? liveUrl) : null) : (snapshot?.photoDataUrl ?? null);
  const photoPending = live ? !photoPath : !snapshot?.photoPath;

  // Whatever we last saw live is what the card shows next time we're offline.
  useEffect(() => {
    if (!live || !status || !year || !qrValue) return;
    const exec = user.role === 'exec';
    saveSnapshot({ name: user.name, status, year, photoPath, photoDataUrl, qrValue, offsetMs, savedAt: Date.now(), exec });
  }, [live, status, year, user?.name, user?.role, photoPath, photoDataUrl, qrValue, offsetMs]);

  const [verified, setVerified] = useState(isEmailVerified);
  const [claimTick, setClaimTick] = useState(0);
  const rerunClaim = useRef(false);

  // A paid list from last year may already cover this member. Ask on server-confirmed data, and ask again
  // (next server snapshot, or after the email is verified) until the answer can't change.
  useEffect(() => {
    if (!live || !uid || serverTick === 0 || status === 'active') return;
    if (claimedFor.has(uid)) return;
    if (claiming.has(uid)) {
      rerunClaim.current = true; // e.g. verified while a claim with the old token was in flight
      return;
    }
    claiming.add(uid);
    claimImport()
      .then((res) => {
        if (claimSettled(res)) claimedFor.add(uid);
      })
      .catch((e) => console.warn('claimImport failed', e))
      .finally(() => {
        claiming.delete(uid);
        if (rerunClaim.current) {
          rerunClaim.current = false;
          setClaimTick((t) => t + 1);
        }
      });
  }, [live, uid, status, serverTick, claimTick]);

  // The verification link is clicked in a mail app or another tab, so re-check on open and on return.
  const recheckEmail = useCallback(() => {
    if (!uid || status === 'active') return;
    if (verified && claimedFor.has(uid)) return;
    refreshEmailVerified()
      .then((ok) => {
        if (!ok) return;
        setVerified(true);
        setClaimTick((t) => t + 1);
      })
      .catch((e) => console.warn('could not refresh the email status', e));
  }, [uid, status, verified]);
  const checkedOnOpen = useRef(false);
  useEffect(() => {
    if (checkedOnOpen.current || !uid) return;
    checkedOnOpen.current = true;
    if (!isEmailVerified()) recheckEmail();
  }, [uid, recheckEmail]);
  useOnResume(recheckEmail);

  const [resend, setResend] = useState<{ note: string | null; waiting: boolean }>({ note: null, waiting: false });
  const resendTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (resendTimer.current) clearTimeout(resendTimer.current);
  }, []);
  const resendEmail = async () => {
    if (resend.waiting) return;
    setResend({ note: null, waiting: true });
    try {
      await resendVerificationEmail();
      setResend({ note: 'Sent. Check your inbox, and your spam folder.', waiting: true });
      resendTimer.current = setTimeout(() => setResend((r) => ({ ...r, waiting: false })), RESEND_WAIT_MS);
    } catch (e) {
      setResend({ note: authErrorMessage(e), waiting: false });
    }
  };
  const showVerify = !verified && !!status && status !== 'active';

  const wide = useWide();
  const card =
    name && status && year && qrValue ? (
      <MembershipCard
        name={name}
        photoUri={photoUri}
        status={status}
        year={year}
        photoPending={photoPending}
        qrValue={qrValue}
        offsetMs={offsetMs}
      />
    ) : null;

  return (
    <ScrollPage center max={wide ? 920 : width.card + 2 * space.lg} gap={space.xl}>
      <View style={[styles.layout, wide && styles.layoutWide]}>
        <View style={styles.cardColumn}>
          {card ?? (
            <Text style={styles.message}>
              {slow ? 'Connect to the internet once to load your card.' : 'Loading your card…'}
            </Text>
          )}
        </View>
        <View style={[styles.side, wide && styles.sideWide]}>
          {showVerify ? (
            <View style={styles.verify}>
              <Notice tone="warn">
                Check your inbox to confirm your email. If you paid last year&apos;s list, your card activates automatically.
              </Notice>
              <Button secondary label="Resend email" disabled={resend.waiting} onPress={() => void resendEmail()} />
              {resend.note ? <Notice tone={resend.waiting ? 'info' : 'error'}>{resend.note}</Notice> : null}
            </View>
          ) : null}
          {card ? <AddToHomeScreen /> : null}
          {wide ? (
            <View style={styles.actionsWide}>
              <TextLink row align="flex-start" href={"/partners" as Href}>Partners & discounts</TextLink>
              {card ? <TextLink row align="flex-start" href="/photo">Change photo</TextLink> : null}
              <TextButton row label="Sign out" onPress={() => void signOutNow()} />
            </View>
          ) : (
            <View style={styles.actions}>
              <TextLink href={"/partners" as Href}>Partners & discounts</TextLink>
              {card ? <TextLink href="/photo">Change photo</TextLink> : null}
              <Button secondary label="Sign out" onPress={() => void signOutNow()} />
            </View>
          )}
        </View>
      </View>
    </ScrollPage>
  );
}

const styles = StyleSheet.create({
  layout: { width: '100%', gap: space.xl },
  layoutWide: { flexDirection: 'row', alignItems: 'flex-start', gap: 64, justifyContent: 'center' },
  cardColumn: { width: '100%', maxWidth: 420, alignSelf: 'center', flexShrink: 0 },
  message: { ...type.heading, color: color.muted, textAlign: 'center', paddingVertical: space.xxl },
  side: { width: '100%', maxWidth: width.card, alignSelf: 'center', gap: space.lg },
  sideWide: { flex: 1, maxWidth: 340, alignSelf: 'flex-start', paddingTop: space.lg },
  actions: { gap: space.xs },
  actionsWide: { borderTopWidth: 2, borderTopColor: color.ink },
  verify: { gap: space.md },
});
