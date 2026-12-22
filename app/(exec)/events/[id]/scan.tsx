import { useIsFocused, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/useSession';
import { addNonMember, checkInAtDoor, EVENT_MISSING, useEvent, type EventRow, type EventStatus } from '@/data/events';
import { UNKNOWN_MEMBER } from '@/data/memberships';
import { decodeMemberQr } from '@/domain/qr';
import { withTimeout } from '@/domain/timeout';
import { useWakeLock } from '@/pwa/useWakeLock';
import { CameraError, type CameraProblem } from '@/scan/CameraError';
import { doorMessage, NO_ANSWER, NO_EVENT, NOT_A_CARD, type DoorMessage } from '@/scan/doorResult';
import { DoorResultPanel } from '@/scan/DoorResultPanel';
import { isMuted, setMuted, signal, unlockSound, useUnlockSound } from '@/scan/feedback';
import { NameSheet } from '@/scan/NameSheet';
import { QrScanner } from '@/scan/QrScanner';
import { isOwnRetry, markSeen, rememberUnconfirmed } from '@/scan/timedOutCheckIns';
import { useCheckInCount } from '@/scan/useCheckInCount';
import { Viewfinder } from '@/scan/Viewfinder';
import { Button } from '@/ui/form';
import { goBack } from '@/ui/goBack';
import { Chevron, Notice, Page, ScreenHeader, useWide } from '@/ui/kit';
import { color, radius, space, touch, type, width } from '@/ui/theme';

/** A plain member result clears itself; everything else waits for a tap. */
const MEMBER_HOLD_MS = 1500;
/** The same code still in front of the camera after its result is not read again for this long. */
const REPEAT_IGNORE_MS = 8000;
/** A check-in on bad Wi-Fi may never settle; after this long the exec can move on. */
const CHECK_IN_TIMEOUT_MS = 6000;

/** Two execs scanning one card at once: the slower write is refused, and trying again finds the first one's. */
async function checkInOnceMore(eventId: string, uid: string, execUid: string) {
  try {
    return await checkInAtDoor(eventId, uid, execUid);
  } catch (e) {
    if ((e as { code?: string } | null)?.code !== 'permission-denied') throw e;
    return checkInAtDoor(eventId, uid, execUid);
  }
}

export default function EventScan() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { uid: execUid, status: session } = useSession();
  const { event, status } = useEvent(id);

  if (session === 'loading') return null;
  if (!execUid || status === 'missing') {
    return (
      <Page>
        <ScreenHeader title="Scan cards" back={{ label: 'Back to events', onPress: () => router.replace('/events' as Href) }} />
        <Notice tone="error">{execUid ? "This event doesn't exist" : 'Sign in again to check people in.'}</Notice>
      </Page>
    );
  }
  return <DoorScanner key={id} id={id} execUid={execUid} event={event} status={status} />;
}

function DoorScanner({ id, execUid, event, status }: { id: string; execUid: string; event: EventRow | null; status: EventStatus }) {
  const router = useRouter();
  const focused = useIsFocused();
  const wide = useWide();
  const { count: memberCount, refresh: refreshCount } = useCheckInCount(id);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState<DoorMessage | null>(null);
  const [naming, setNaming] = useState(false);
  const [muted, setMutedState] = useState(isMuted);
  const [changing, setChanging] = useState<1 | -1 | null>(null);
  const [countError, setCountError] = useState<string | null>(null);
  const [cameraProblem, setCameraProblem] = useState<CameraProblem | null>(null);
  const mounted = useRef(true);
  /** A check-in is running or its result is showing. A ref, as two reads can arrive before a render. */
  const busy = useRef(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The code to ignore once the result on screen is dismissed, then the one dismissed last. */
  const shownCode = useRef<string | null>(null);
  const lastCode = useRef<{ code: string; at: number } | null>(null);
  useWakeLock(focused);
  useUnlockSound();
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (holdTimer.current) clearTimeout(holdTimer.current);
    };
  }, []);

  const dismiss = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    if (shownCode.current) lastCode.current = { code: shownCode.current, at: Date.now() };
    shownCode.current = null;
    setMessage(null);
    busy.current = false;
  };

  /** `code` is left out when scanning the same card again straight away makes sense. */
  const show = (next: DoorMessage, code: string | null) => {
    shownCode.current = code;
    setChecking(false);
    setMessage(next);
    if (!muted) signal(next.look);
    if (next.look === 'member') holdTimer.current = setTimeout(dismiss, MEMBER_HOLD_MS);
  };

  const checkInMember = async (uid: string) => {
    busy.current = true;
    setChecking(true);
    const startedAt = Date.now();
    try {
      // withTimeout drops a result that arrives after the timeout, so it can't replace the next person's.
      const res = await withTimeout(checkInOnceMore(id, uid, execUid), CHECK_IN_TIMEOUT_MS, () => new Error('timed out'));
      const saved = res.outcome === 'member' || res.outcome === 'member-no-photo';
      if (!mounted.current) {
        // Saved, but the exec left before seeing it.
        if (saved) rememberUnconfirmed(id, uid, startedAt);
        return;
      }
      const ownRetry =
        res.outcome === 'duplicate' && isOwnRetry(id, uid, { firstScannedAt: res.firstScannedAt, scannedBy: res.scannedBy, execUid });
      if (res.outcome !== 'not-member') markSeen(id, uid);
      if (saved || ownRetry) refreshCount();
      show(doorMessage(res, ownRetry), uid);
    } catch (e) {
      const reason = e instanceof Error ? e.message : '';
      const known = reason === UNKNOWN_MEMBER ? NOT_A_CARD : reason === EVENT_MISSING ? NO_EVENT : null;
      // Any other failure may have been saved before the connection dropped.
      if (!known) {
        console.warn('check-in failed', e);
        rememberUnconfirmed(id, uid, startedAt);
      }
      if (mounted.current) show(known ?? NO_ANSWER, known ? uid : null);
    }
  };

  const onScan = (text: string) => {
    if (!focused || naming || busy.current) return;
    const uid = decodeMemberQr(text);
    const code = uid ?? text;
    const last = lastCode.current;
    if (last && last.code === code && Date.now() - last.at < REPEAT_IGNORE_MS) return;
    if (uid) {
      void checkInMember(uid);
      return;
    }
    busy.current = true;
    show(NOT_A_CARD, code);
  };

  const openNames = () => {
    dismiss();
    setNaming(true);
  };
  const pickName = (uid: string) => {
    setNaming(false);
    if (!busy.current) void checkInMember(uid);
  };

  const changeCount = async (delta: 1 | -1) => {
    if (changing) return;
    setChanging(delta);
    setCountError(null);
    try {
      await addNonMember(id, delta);
    } catch (e) {
      console.warn('non-member count failed', e);
      if (mounted.current) setCountError(`Couldn't ${delta === 1 ? 'add' : 'take away'} the non-member. Check the count and try again.`);
    } finally {
      if (mounted.current) setChanging(null);
    }
  };

  const toggleMuted = () => {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
    if (!next) unlockSound();
  };

  const action =
    message?.look === 'not-member'
      ? {
          label: '+1 non-member',
          busy: changing !== null,
          onPress: () => {
            dismiss();
            void changeCount(1);
          },
        }
      : message?.look === 'no-answer' || message?.look === 'not-card'
        ? { label: 'Check in by name', onPress: openNames }
        : undefined;
  const nonMembers = event?.nonMemberCount;

  return (
    <View style={styles.screen}>
      <View aria-hidden={!!message} style={styles.screen}>
        <Page max={wide ? width.wide : width.list}>
          <View style={styles.header}>
            <Pressable accessibilityRole="button" accessibilityLabel="Back to event" onPress={() => goBack(router, `/events/${id}` as Href)} style={styles.back}>
              <Chevron size={24} />
            </Pressable>
            <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>
              {event?.name ?? 'Scan cards'}
            </Text>
            <Button label={muted ? 'Unmute' : 'Mute'} variant="quiet" compact onPress={toggleMuted} />
          </View>
          <View style={[styles.body, wide && styles.bodyWide]}>
            <Viewfinder aim={focused && !cameraProblem && !checking}>
              {cameraProblem ? (
                <CameraError problem={cameraProblem} onRetry={() => setCameraProblem(null)} />
              ) : focused ? (
                <QrScanner onScan={onScan} onError={setCameraProblem} />
              ) : null}
              {checking ? (
                <View style={[StyleSheet.absoluteFill, styles.checking]}>
                  <Text accessibilityLiveRegion="polite" style={styles.checkingText}>
                    Checking…
                  </Text>
                </View>
              ) : null}
            </Viewfinder>
            <View style={[styles.controls, wide && styles.controlsWide]}>
              <View style={styles.counts}>
                <Text style={styles.count}>Members: {memberCount ?? '–'}</Text>
                <Text style={styles.count}>Non-members: {nonMembers ?? '–'}</Text>
              </View>
              {status === 'error' ? <Text style={styles.stale}>No connection. The counts may be out of date.</Text> : null}
              {countError ? <Notice tone="error">{countError}</Notice> : null}
              <View style={styles.stepper}>
                <Button
                  label="−1"
                  accessibilityLabel="−1 non-member"
                  variant="secondary"
                  busy={changing === -1}
                  disabled={changing !== null || !nonMembers}
                  onPress={() => void changeCount(-1)}
                  style={styles.minus}
                />
                <Button label="+1 non-member" busy={changing === 1} disabled={changing !== null} onPress={() => void changeCount(1)} style={styles.plus} />
              </View>
              <Button label="Check in by name" variant="secondary" icon="search" disabled={checking} onPress={openNames} />
            </View>
          </View>
        </Page>
      </View>
      {message ? <DoorResultPanel message={message} onDismiss={dismiss} action={action} /> : null}
      <NameSheet visible={naming} onPick={pickName} onClose={() => setNaming(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  back: { width: touch, height: touch, marginLeft: -space.md, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  title: { ...type.heading, color: color.ink, flex: 1 },
  body: { flex: 1, gap: space.md },
  bodyWide: { flexDirection: 'row', gap: space.xl },
  controls: { gap: space.sm },
  controlsWide: { width: 300, justifyContent: 'flex-end' },
  counts: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: space.lg },
  count: { ...type.lead, color: color.ink, fontVariant: ['tabular-nums'] },
  stale: { ...type.small, color: color.muted },
  stepper: { flexDirection: 'row', gap: space.sm },
  minus: { width: 72 },
  plus: { flex: 1 },
  checking: { alignItems: 'center', justifyContent: 'center', backgroundColor: color.scrim },
  checkingText: { ...type.scan, color: color.onDark },
});
