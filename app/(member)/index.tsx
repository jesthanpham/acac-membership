import { Link, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { signOutNow, useSession } from '@/auth/useSession';
import { clearSnapshot, loadSnapshot, saveSnapshot } from '@/card/cardSnapshot';
import { claimedFor, claiming } from '@/card/claimState';
import { MembershipCard } from '@/card/MembershipCard';
import { useServerClock } from '@/card/useServerClock';
import { claimImport, watchMyMemberships } from '@/data/memberships';
import { photoDownloadUrl, urlToDataUrl } from '@/data/photos';
import { serverNow } from '@/domain/clock';
import { cardStatus } from '@/domain/cardStatus';
import { membershipYear } from '@/domain/membershipYear';
import { encodeMemberQr } from '@/domain/qr';
import { AddToHomeScreen } from '@/pwa/AddToHomeScreen';
import type { MembershipDoc } from '@/types';
import { Button } from '@/ui/form';

const NO_CARD_MS = 5000;

export default function MemberHome() {
  const { user, uid } = useSession();
  const qrValue = uid ? encodeMemberQr(uid) : null;
  const [snapshot] = useState(() => {
    const s = loadSnapshot();
    return s && s.qrValue === qrValue ? s : null; // never show someone else's cached card
  });
  const [memberships, setMemberships] = useState<MembershipDoc[] | null>(null);
  const [photo, setPhoto] = useState<{ path: string; liveUrl: string | null; dataUrl: string | null } | null>(null);
  const [serverTick, setServerTick] = useState(0);
  const [slow, setSlow] = useState(false);
  const offsetMs = useServerClock(snapshot?.offsetMs ?? 0);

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
    saveSnapshot({ name: user.name, status, year, photoPath, photoDataUrl, qrValue, offsetMs, savedAt: Date.now() });
  }, [live, status, year, user?.name, photoPath, photoDataUrl, qrValue, offsetMs]);

  // A paid list from last year may already cover this member. Ask once per open, but only on
  // server-confirmed data, and retry on the next server snapshot if the call fails.
  useEffect(() => {
    if (!live || !uid || serverTick === 0 || status === 'active') return;
    if (claimedFor.has(uid) || claiming.has(uid)) return;
    claiming.add(uid);
    claimImport()
      .then(() => claimedFor.add(uid))
      .catch((e) => console.warn('claimImport failed', e))
      .finally(() => claiming.delete(uid));
  }, [live, uid, status, serverTick]);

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
    <ScrollView contentContainerStyle={styles.screen}>
      {card ?? (
        <Text style={styles.message}>
          {slow ? 'Connect to the internet once to load your card.' : 'Loading your card…'}
        </Text>
      )}
      {card ? <AddToHomeScreen /> : null}
      <View style={styles.actions}>
        <Link href={"/partners" as Href} style={styles.link}>
          Partners & discounts
        </Link>
        {card ? (
          <Link href="/photo" style={styles.link}>
            Change photo
          </Link>
        ) : null}
        <Button secondary label="Sign out" onPress={() => {
            clearSnapshot();
            void signOutNow();
          }} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flexGrow: 1, padding: 16, justifyContent: 'center', gap: 20 },
  message: { fontSize: 20, textAlign: 'center' },
  actions: { alignItems: 'center', gap: 8, maxWidth: 380, width: '100%', alignSelf: 'center' },
  link: { color: '#0b57d0', fontSize: 16, paddingVertical: 8 },
});
