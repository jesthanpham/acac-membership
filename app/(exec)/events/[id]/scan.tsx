import { useIsFocused, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/useSession';
import { addNonMember, checkInAtDoor, EVENT_MISSING, useEvent, type EventRow } from '@/data/events';
import { UNKNOWN_MEMBER } from '@/data/memberships';
import { decodeMemberQr } from '@/domain/qr';
import { serverDate } from '@/domain/serverClock';
import { withTimeout } from '@/domain/timeout';
import { useWakeLock } from '@/pwa/useWakeLock';
import { reportFailure } from '@/report/reportFailure';
import { CameraError, type CameraProblem } from '@/scan/CameraError';
import { doorMessage, NO_ANSWER, NO_EVENT, NOT_A_CARD, photoMissing, type DoorMessage } from '@/scan/doorResult';
import { DoorResultPanel } from '@/scan/DoorResultPanel';
import { isMuted, setMuted, signal, unlockSound, useUnlockSound } from '@/scan/feedback';
import { NameSheet } from '@/scan/NameSheet';
import { QrScanner } from '@/scan/QrScanner';
import { isOwnRetry, markSeen, rememberUnconfirmed } from '@/scan/timedOutCheckIns';
import { useCheckInCount } from '@/scan/useCheckInCount';
import { Viewfinder } from '@/scan/Viewfinder';
import { Button } from '@/ui/form';
import { goBack } from '@/ui/goBack';
import { Chevron, LiveRegion, Notice, Page, ScreenHeader, useWide } from '@/ui/kit';
import type { SettledPhoto } from '@/ui/MemberPhoto';
import { color, radius, space, touch, type, width } from '@/ui/theme';

/** A plain member result clears itself this long after their photo shows; everything else waits for a tap. */
const MEMBER_HOLD_MS = 1500;
/** A member's photo that hasn't shown by now turns the screen amber, to be checked against ID. */
const PHOTO_WAIT_MS = 4000;
/** The same code is not read again until it has been out of view for this long. */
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
  const { event, nonMemberCount, status, offline } = useEvent(id);

  // A reloaded page knows who is signed in before their profile arrives, and on a weak signal that can take a while.
  // The scanner doesn't need the profile, so only wait when nobody is known yet, and say so instead of a blank page.
  if (!execUid || status === 'missing') {
    return (
      <Page>
        <ScreenHeader title="Scan cards" back={{ label: 'Back to events', onPress: () => router.replace('/events' as Href) }} />
        {!execUid && session === 'loading' ? (
          <Notice>Connecting…</Notice>
        ) : (
          <Notice tone="error">{execUid ? "This event doesn't exist" : 'Sign in again to check people in.'}</Notice>
        )}
      </Page>
    );
  }
  return (
    <DoorScanner key={id} id={id} execUid={execUid} event={event} nonMembers={nonMemberCount} offline={offline || status === 'error'} />
  );
}

type DoorScannerProps = { id: string; execUid: string; event: EventRow | null; nonMembers: number | undefined; offline: boolean };

function DoorScanner({ id, execUid, event, nonMembers, offline }: DoorScannerProps) {
  const router = useRouter();
  const focused = useIsFocused();
  const wide = useWide();
  const { count: memberCount, refresh: refreshCount } = useCheckInCount(id);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState<DoorMessage | null>(null);
  const [naming, setNaming] = useState(false);
  const [muted, setMutedState] = useState(isMuted);
  /** +1 and −1 taps not saved yet, the one being saved first. Saved one after another, so a slow save never locks the buttons. */
  const [unsaved, setUnsaved] = useState<(1 | -1)[]>([]);
  const queue = useRef<(1 | -1)[]>([]);
  const saving = useRef(false);
  const [countError, setCountError] = useState<string | null>(null);
  const [cameraProblem, setCameraProblem] = useState<CameraProblem | null>(null);
  const mounted = useRef(true);
  /** A check-in is running or its result is showing. A ref, as two reads can arrive before a render. */
  const busy = useRef(false);
  /** Set only while a green screen waits for its photo, then while it holds it. */
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** What had the keyboard focus before the answer or the name list covered it. */
  const returnFocus = useRef<{ focus: () => void } | null>(null);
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

  const covered = checking || naming || !!message;
  useEffect(() => {
    if (covered) return;
    returnFocus.current?.focus();
    returnFocus.current = null;
  }, [covered]);
  const keepFocus = () => {
    if (returnFocus.current || typeof document === 'undefined') return;
    const el = document.activeElement;
    if (el instanceof HTMLElement && el !== document.body) returnFocus.current = el;
  };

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
    keepFocus();
    shownCode.current = code;
    setChecking(false);
    setMessage(next);
    if (!muted) signal(next.look);
    // With no photo to wait for, nothing was compared, so it stays until tapped.
    if (next.look === 'member' && next.person?.photoPath) holdTimer.current = setTimeout(giveUpOnPhoto, PHOTO_WAIT_MS);
  };

  /** Changes what is on screen without show(), so there is no second sound and a late photo can still appear. */
  const giveUpOnPhoto = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    setMessage((m) => m && photoMissing(m));
  };

  const onPhotoSettled = (how: SettledPhoto) => {
    // Not waiting: another answer, or already amber, where a late photo changes nothing.
    if (!holdTimer.current) return;
    if (how !== 'loaded') return giveUpOnPhoto();
    clearTimeout(holdTimer.current);
    holdTimer.current = setTimeout(dismiss, MEMBER_HOLD_MS);
  };

  const checkInMember = async (uid: string) => {
    busy.current = true;
    setChecking(true);
    const startedAt = serverDate().getTime();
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
      show(doorMessage(res, ownRetry, serverDate()), uid);
    } catch (e) {
      const reason = e instanceof Error ? e.message : '';
      const known = reason === UNKNOWN_MEMBER ? NOT_A_CARD : reason === EVENT_MISSING ? NO_EVENT : null;
      // Any other failure may have been saved before the connection dropped.
      if (!known) {
        reportFailure('doorCheckIn', e);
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
    if (last && last.code === code && Date.now() - last.at < REPEAT_IGNORE_MS) {
      last.at = Date.now();
      return;
    }
    if (uid) {
      void checkInMember(uid);
      return;
    }
    busy.current = true;
    show(NOT_A_CARD, code);
  };

  const openNames = () => {
    keepFocus();
    dismiss();
    setNaming(true);
  };
  const pickName = (uid: string) => {
    setNaming(false);
    if (!busy.current) void checkInMember(uid);
  };

  const changeCount = async (delta: 1 | -1) => {
    queue.current.push(delta);
    setUnsaved([...queue.current]);
    if (saving.current) return;
    saving.current = true;
    try {
      while (queue.current.length) {
        const next = queue.current[0];
        try {
          await addNonMember(id, next);
          queue.current.shift();
          // Only now: a tap for the next person must not wipe the news that the last ones were lost.
          if (mounted.current) setCountError(null);
        } catch (e) {
          reportFailure('nonMemberCount', e);
          // Whatever was tapped after it is dropped too: the exec is told to look at the count, and may count again.
          const lost = queue.current.length;
          queue.current = [];
          if (mounted.current) {
            setCountError(
              lost === 1
                ? `Couldn't ${next === 1 ? 'add' : 'take away'} the non-member. Check the count and try again.`
                : `Couldn't save your last ${lost} changes to the non-member count. Check the count and try again.`,
            );
          }
        }
        if (mounted.current) setUnsaved([...queue.current]);
      }
    } finally {
      saving.current = false;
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
          onPress: () => {
            dismiss();
            void changeCount(1);
          },
        }
      : message?.look === 'no-answer' || message?.look === 'not-card'
        ? { label: 'Check in by name', onPress: openNames }
        : undefined;
  /** The count once everything tapped so far is saved; −1 stops at zero. */
  const expected = (nonMembers ?? 0) + unsaved.reduce((n: number, d) => n + d, 0);
  const members = `Members: ${memberCount ?? '–'}`;
  // Shown as it will be once the taps are saved, so a slow save doesn't look like a tap that missed.
  const others = `Non-members: ${nonMembers === undefined ? '–' : Math.max(0, expected)}`;

  return (
    <View style={styles.screen}>
      <View {...({ inert: !!message } as object)} aria-hidden={!!message} style={styles.screen}>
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
              <View accessibilityLiveRegion="polite" style={[StyleSheet.absoluteFill, styles.overlay, checking && styles.checking]}>
                {checking ? <Text style={styles.checkingText}>Checking…</Text> : null}
              </View>
            </Viewfinder>
            <View style={[styles.controls, wide && styles.controlsWide]}>
              <View style={styles.counts}>
                <Text style={styles.count}>{members}</Text>
                <Text style={styles.count}>{others}</Text>
              </View>
              {offline ? <Text style={styles.stale}>No connection. The counts may be out of date.</Text> : null}
              <LiveRegion gap={space.sm}>{countError ? <Notice tone="error">{countError}</Notice> : null}</LiveRegion>
              <View style={styles.stepper}>
                <Button
                  label="−1"
                  accessibilityLabel="−1 non-member"
                  variant="secondary"
                  disabled={expected <= 0}
                  onPress={() => void changeCount(-1)}
                  style={styles.minus}
                />
                <Button label="+1 non-member" onPress={() => void changeCount(1)} style={styles.plus} />
              </View>
              {unsaved.length ? <Text style={styles.stale}>{`Saving ${unsaved.length} ${unsaved.length === 1 ? 'change' : 'changes'}…`}</Text> : null}
              <Button label="Check in by name" variant="secondary" icon="search" disabled={checking} onPress={openNames} />
            </View>
          </View>
        </Page>
      </View>
      {message ? <DoorResultPanel message={message} eventName={event?.name} counts={`${members} · ${others}`} onDismiss={dismiss} onPhotoSettled={onPhotoSettled} action={action} /> : null}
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
  overlay: { alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' },
  checking: { backgroundColor: color.scrim, pointerEvents: 'auto' },
  checkingText: { ...type.doorLong, color: color.onDark },
});
