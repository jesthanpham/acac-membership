import { useIsFocused, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/useSession';
import { addNonMember, checkIn, useAttendance, type CheckInResult } from '@/data/events';
import { decodeMemberQr } from '@/domain/qr';
import { torontoTime } from '@/domain/torontoTime';
import { CameraError, type CameraProblem } from '@/scan/CameraError';
import { QrScanner } from '@/scan/QrScanner';
import { Button } from '@/ui/form';
import { MemberPhoto } from '@/ui/MemberPhoto';
import { goBack } from '@/ui/goBack';

const HOLD_MS = 2000;
/** Longest the result waits for the member's photo before the 2 s hold starts anyway. */
const PHOTO_WAIT_MS = 4000;
/** The same card still in front of the camera after its result is not scanned again for this long. */
const REPEAT_IGNORE_MS = 8000;
const TAP_LOCK_MS = 500;

type Shown = { kind: 'result'; res: CheckInResult } | { kind: 'error'; message: string } | null;

// Duplicate is a red-orange, clearly unlike the amber not-member panel. Text is white on the dark panels.
const COLORS = { member: '#1b8a3a', 'not-member': '#f5a623', duplicate: '#d84315' } as const;
const TEXT = { member: '#fff', 'not-member': '#000', duplicate: '#fff' } as const;
const ERROR_BG = '#b00020';

export default function EventScan() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { uid: execUid } = useSession();
  const focused = useIsFocused();
  const { nonMemberCount } = useAttendance(id);
  const [shown, setShown] = useState<Shown>(null);
  const [locked, setLocked] = useState(false);
  const [cameraProblem, setCameraProblem] = useState<CameraProblem | null>(null);
  const busy = useRef(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holding = useRef(false);
  const shownUid = useRef<string | null>(null);
  const lastResult = useRef<{ uid: string; at: number } | null>(null);
  const lockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
      if (lockTimer.current) clearTimeout(lockTimer.current);
    },
    [],
  );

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
    try {
      const res = await checkIn(id, uid, execUid ?? '');
      shownUid.current = uid;
      show({ kind: 'result', res }, !!res.member.photoPath);
    } catch (e) {
      show({ kind: 'error', message: e instanceof Error && e.message === 'Unknown member' ? 'Unknown member' : 'Could not check in. Try again.' });
    }
  };

  const plusOne = async () => {
    if (locked) return;
    setLocked(true);
    lockTimer.current = setTimeout(() => setLocked(false), TAP_LOCK_MS);
    try {
      await addNonMember(id);
    } catch {
      setLocked(false);
    }
  };

  const res = shown?.kind === 'result' ? shown.res : null;
  const textColor = { color: res ? TEXT[res.outcome] : '#fff' };
  return (
    <View style={styles.screen}>
      <View style={styles.camera}>
        {cameraProblem ? (
          <CameraError problem={cameraProblem} onRetry={() => setCameraProblem(null)} />
        ) : focused ? (
          <QrScanner onScan={onScan} onError={setCameraProblem} paused={shown !== null} />
        ) : null}
        {shown ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss result"
            onPress={dismiss}
            style={[StyleSheet.absoluteFill, styles.panel, { backgroundColor: res ? COLORS[res.outcome] : ERROR_BG }]}
          >
            {res ? (
              <>
                <MemberPhoto name={res.member.name} photoPath={res.member.photoPath} size={280} onSettled={startHold} />
                <Text style={[styles.name, textColor]}>{res.member.name}</Text>
                <Text style={[styles.big, textColor]}>
                  {res.outcome === 'member'
                    ? 'Member price'
                    : res.outcome === 'not-member'
                      ? 'Not a member: regular price'
                      : `Already checked in at ${res.firstScannedAt ? torontoTime(res.firstScannedAt) : '?'}`}
                </Text>
              </>
            ) : (
              <Text style={[styles.big, textColor]}>{shown.kind === 'error' ? shown.message : ''}</Text>
            )}
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.count}>Non-members: {nonMemberCount}</Text>
      <Button label="+1 non-member" disabled={locked} onPress={plusOne} />
      <Button label="Done" secondary onPress={() => goBack(router, `/events/${id}` as Href)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 12, gap: 10, maxWidth: 520, width: '100%', alignSelf: 'center' },
  camera: { flex: 1, minHeight: 320, borderRadius: 12, overflow: 'hidden', backgroundColor: '#000' },
  panel: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 16 },
  name: { fontSize: 32, fontWeight: '800', textAlign: 'center' },
  big: { fontSize: 26, fontWeight: '700', textAlign: 'center' },
  count: { fontSize: 18, fontWeight: '600', textAlign: 'center' },
});
