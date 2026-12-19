import { useIsFocused, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/useSession';
import { addNonMember, checkIn, useAttendance, type CheckInResult } from '@/data/events';
import { decodeMemberQr } from '@/domain/qr';
import { withTimeout } from '@/domain/timeout';
import { torontoTime } from '@/domain/torontoTime';
import { CameraError, type CameraProblem } from '@/scan/CameraError';
import { QrScanner } from '@/scan/QrScanner';
import { isOwnUnconfirmed, markSeen, rememberUnconfirmed } from '@/scan/timedOutCheckIns';
import { Button } from '@/ui/form';
import { Notice, Page, useWide } from '@/ui/kit';
import { color, font, radius, space, type } from '@/ui/theme';
import { MemberPhoto } from '@/ui/MemberPhoto';
import { goBack } from '@/ui/goBack';

const HOLD_MS = 2000;
/** Longest the result waits for the member's photo before the 2 s hold starts anyway. */
const PHOTO_WAIT_MS = 4000;
/** The same card still in front of the camera after its result is not scanned again for this long. */
const REPEAT_IGNORE_MS = 8000;
const TAP_LOCK_MS = 500;
/** A check-in on bad Wi-Fi may never settle; after this long the exec can scan again. */
const CHECK_IN_TIMEOUT_MS = 10_000;
const TIMED_OUT = 'That took too long. Check your connection and scan again.';

/** `ownRetry`: a duplicate that is probably our own earlier attempt, which timed out but was saved. */
type Shown =
  | { kind: 'checking' }
  | { kind: 'result'; res: CheckInResult; ownRetry: boolean }
  | { kind: 'error'; message: string }
  | null;

// Duplicate is a dark red, clearly unlike the amber not-member panel. Text is white on the dark panels.
// `unsure` is never green: the app can't tell our own saved retry from a card somebody else just used.
const COLORS = { member: color.member, 'not-member': color.notMember, duplicate: color.duplicate, unsure: color.notMember } as const;
const TEXT = { member: color.onDark, 'not-member': color.onAmber, duplicate: color.onDark, unsure: color.onAmber } as const;
const ERROR_BG = color.bad;

export default function EventScan() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { uid: execUid } = useSession();
  const focused = useIsFocused();
  const wide = useWide();
  const { nonMemberCount } = useAttendance(id);
  const [shown, setShown] = useState<Shown>(null);
  const [locked, setLocked] = useState(false);
  const [plusOneError, setPlusOneError] = useState(false);
  const [cameraProblem, setCameraProblem] = useState<CameraProblem | null>(null);
  const mounted = useRef(true);
  const busy = useRef(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holding = useRef(false);
  const shownUid = useRef<string | null>(null);
  const lastResult = useRef<{ uid: string; at: number } | null>(null);
  const lockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (holdTimer.current) clearTimeout(holdTimer.current);
      if (lockTimer.current) clearTimeout(lockTimer.current);
    };
  }, []);

  const dismiss = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    if (shownUid.current) lastResult.current = { uid: shownUid.current, at: Date.now() };
    shownUid.current = null;
    setShown(null);
    busy.current = false;
  };
  const startHold = () => {
    if (holding.current) return;
    holding.current = true;
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = setTimeout(dismiss, HOLD_MS);
  };
  /** Show a result. With a photo, the 2 s hold starts once it has loaded or failed (at most PHOTO_WAIT_MS). */
  const show = (s: Shown, waitForPhoto = false) => {
    holding.current = false;
    setShown(s);
    if (waitForPhoto) holdTimer.current = setTimeout(startHold, PHOTO_WAIT_MS);
    else startHold();
  };

  const onScan = async (text: string) => {
    if (!focused || busy.current) return;
    const uid = decodeMemberQr(text);
    const last = lastResult.current;
    if (uid && last && last.uid === uid && Date.now() - last.at < REPEAT_IGNORE_MS) return;
    busy.current = true;
    if (!uid) {
      show({ kind: 'error', message: 'Not an ACAC card' });
      return;
    }
    setShown({ kind: 'checking' });
    const startedAt = Date.now();
    try {
      // withTimeout drops a result that arrives after the timeout, so it can't replace the next person's.
      const res = await withTimeout(checkIn(id, uid, execUid ?? ''), CHECK_IN_TIMEOUT_MS, () => new Error(TIMED_OUT));
      if (!mounted.current) {
        // Saved, but the exec left before seeing it.
        if (res.outcome === 'member') rememberUnconfirmed(id, uid, startedAt);
        return;
      }
      const ownRetry = res.outcome === 'duplicate' && isOwnUnconfirmed(id, uid, res.firstScannedAt);
      if (res.outcome !== 'not-member') markSeen(id, uid);
      shownUid.current = uid;
      show({ kind: 'result', res, ownRetry }, !!res.member.photoPath);
    } catch (e) {
      const message = e instanceof Error ? e.message : '';
      // Any other failure may have been saved before the connection dropped.
      if (message !== 'Unknown member') rememberUnconfirmed(id, uid, startedAt);
      if (!mounted.current) return;
      show({ kind: 'error', message: message === 'Unknown member' || message === TIMED_OUT ? message : 'Could not check in. Try again.' });
    }
  };

  const plusOne = async () => {
    if (locked) return;
    setLocked(true);
    setPlusOneError(false);
    lockTimer.current = setTimeout(() => setLocked(false), TAP_LOCK_MS);
    try {
      await addNonMember(id);
    } catch {
      setPlusOneError(true);
      setLocked(false);
    }
  };

  const res = shown?.kind === 'result' ? shown.res : null;
  const ownRetry = shown?.kind === 'result' && shown.ownRetry;
  const look = res ? (ownRetry ? 'unsure' : res.outcome) : null;
  const firstTime = res?.firstScannedAt ? torontoTime(res.firstScannedAt) : '?';
  const textColor = { color: look ? TEXT[look] : color.onDark };
  return (
    <Page max={wide ? 1040 : 640} gap={space.md} style={wide && styles.wideRow}>
      <View style={styles.camera}>
        {cameraProblem ? (
          <CameraError problem={cameraProblem} onRetry={() => setCameraProblem(null)} />
        ) : focused ? (
          <QrScanner onScan={onScan} onError={setCameraProblem} paused={shown !== null} />
        ) : null}
        {shown?.kind === 'checking' ? (
          <View style={[StyleSheet.absoluteFill, styles.panel, styles.checking]}>
            <Text accessibilityLiveRegion="polite" style={[styles.big, textColor]}>Checking…</Text>
          </View>
        ) : shown ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss result"
            onPress={dismiss}
            style={[StyleSheet.absoluteFill, styles.panel, { backgroundColor: look ? COLORS[look] : ERROR_BG }]}
          >
            {res ? (
              <>
                <MemberPhoto name={res.member.name} photoPath={res.member.photoPath} size={280} onSettled={startHold} />
                <Text style={[styles.name, textColor]}>{res.member.name}</Text>
                <Text style={[styles.big, textColor]}>
                  {look === 'member'
                    ? 'Member price'
                    : look === 'not-member'
                      ? 'Not a member: regular price'
                      : look === 'unsure'
                        ? 'Member: check the photo'
                        : `Already checked in at ${firstTime}`}
                </Text>
                {ownRetry ? (
                  <Text style={[styles.note, textColor]}>
                    Checked in at {firstTime}, most likely by the scan that timed out. Member price if the photo matches.
                  </Text>
                ) : null}
              </>
            ) : (
              <Text style={[styles.big, textColor]}>{shown.kind === 'error' ? shown.message : ''}</Text>
            )}
          </Pressable>
        ) : null}
      </View>
      <View style={[styles.controls, wide && styles.controlsWide]}>
        <Text style={styles.count}>Non-members: {nonMemberCount}</Text>
        {plusOneError ? (
          <View accessibilityLiveRegion="polite">
            <Notice tone="error">Could not add the non-member. Try again.</Notice>
          </View>
        ) : null}
        <Button label="+1 non-member" disabled={locked} onPress={plusOne} />
        <Button label="Done" secondary onPress={() => goBack(router, `/events/${id}` as Href)} />
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  wideRow: { flexDirection: 'row', alignItems: 'stretch', gap: 32 },
  camera: { flex: 1, minHeight: 320, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: color.black },
  controls: { gap: space.sm },
  controlsWide: { width: 300, justifyContent: 'flex-end' },
  panel: { alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.lg },
  name: { fontFamily: font.bold, fontSize: 40, lineHeight: 42, textAlign: 'center', letterSpacing: -0.4 },
  big: { fontFamily: font.bold, fontSize: 34, lineHeight: 38, textAlign: 'center', letterSpacing: -0.2 },
  note: { ...type.lead, textAlign: 'center' },
  checking: { backgroundColor: color.scrim },
  count: { ...type.heading, color: color.ink, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
