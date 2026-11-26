import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/useSession';
import { addNonMember, checkIn, useAttendance, type CheckInResult } from '@/data/events';
import { decodeMemberQr } from '@/domain/qr';
import { torontoTime } from '@/domain/torontoTime';
import { QrScanner } from '@/scan/QrScanner';
import { Button } from '@/ui/form';
import { MemberPhoto } from '@/ui/MemberPhoto';

const HOLD_MS = 2000;
const TAP_LOCK_MS = 500;

type Shown = { kind: 'result'; res: CheckInResult } | { kind: 'error'; message: string } | null;

const COLORS = { member: '#1b8a3a', 'not-member': '#f5a623', duplicate: '#f5d90a' } as const;

export default function EventScan() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { uid: execUid } = useSession();
  const focused = useIsFocused();
  const { nonMemberCount } = useAttendance(id);
  const [shown, setShown] = useState<Shown>(null);
  const [locked, setLocked] = useState(false);
  const busy = useRef(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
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
    setShown(null);
    busy.current = false;
  };
  const show = (s: Shown) => {
    setShown(s);
    holdTimer.current = setTimeout(dismiss, HOLD_MS);
  };

  const onScan = async (text: string) => {
    if (!focused || busy.current) return;
    busy.current = true;
    const uid = decodeMemberQr(text);
    if (!uid) {
      show({ kind: 'error', message: 'Not an ACAC card' });
      return;
    }
    try {
      show({ kind: 'result', res: await checkIn(id, uid, execUid ?? '') });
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
  return (
    <View style={styles.screen}>
      <View style={styles.camera}>
        {focused ? <QrScanner onScan={onScan} paused={shown !== null} /> : null}
        {shown ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss result"
            onPress={dismiss}
            style={[StyleSheet.absoluteFill, styles.panel, { backgroundColor: res ? COLORS[res.outcome] : '#b00020' }]}
          >
            {res ? (
              <>
                <MemberPhoto name={res.member.name} photoPath={res.member.photoPath} size={280} />
                <Text style={styles.name}>{res.member.name}</Text>
                <Text style={styles.big}>
                  {res.outcome === 'member'
                    ? 'Member price'
                    : res.outcome === 'not-member'
                      ? 'Not a member: regular price'
                      : `Already checked in at ${res.firstScannedAt ? torontoTime(res.firstScannedAt) : '?'}`}
                </Text>
              </>
            ) : (
              <Text style={styles.big}>{shown.kind === 'error' ? shown.message : ''}</Text>
            )}
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.count}>Non-members: {nonMemberCount}</Text>
      <Button label="+1 non-member" disabled={locked} onPress={plusOne} />
      <Button label="Done" secondary onPress={() => router.back()} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 12, gap: 10, maxWidth: 520, width: '100%', alignSelf: 'center' },
  camera: { flex: 1, minHeight: 320, borderRadius: 12, overflow: 'hidden', backgroundColor: '#000' },
  panel: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 16 },
  name: { fontSize: 32, fontWeight: '800', color: '#000', textAlign: 'center' },
  big: { fontSize: 26, fontWeight: '700', color: '#000', textAlign: 'center' },
  count: { fontSize: 18, fontWeight: '600', textAlign: 'center' },
});
