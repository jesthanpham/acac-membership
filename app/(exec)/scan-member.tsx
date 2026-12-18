import { useIsFocused, useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { decodeMemberQr } from '@/domain/qr';
import { CameraError, type CameraProblem } from '@/scan/CameraError';
import { QrScanner } from '@/scan/QrScanner';
import { Button } from '@/ui/form';
import { goBack } from '@/ui/goBack';

export default function ScanMember() {
  const router = useRouter();
  const [notCard, setNotCard] = useState(false);
  const [found, setFound] = useState(false);
  const [cameraProblem, setCameraProblem] = useState<CameraProblem | null>(null);
  const focused = useIsFocused();
  const handled = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  // The Stack keeps this screen mounted under the member detail: unmount the scanner (releases the camera) until
  // focus returns. The cleanup runs when focus changes, so `found` clears only after a blur.
  useEffect(
    () => () => {
      handled.current = false;
      setFound(false);
    },
    [focused],
  );

  const onScan = (text: string) => {
    if (!focused || notCard || handled.current) return;
    const uid = decodeMemberQr(text);
    if (uid) {
      handled.current = true;
      setFound(true);
      router.push(`/members/${uid}` as Href);
      return;
    }
    setNotCard(true);
    timer.current = setTimeout(() => setNotCard(false), 2000);
  };

  return (
    <View style={styles.screen}>
      <Text style={styles.heading} accessibilityRole="header">Scan a member</Text>
      <View style={styles.camera}>
        {cameraProblem ? (
          <CameraError problem={cameraProblem} onRetry={() => setCameraProblem(null)} />
        ) : focused ? (
          <QrScanner onScan={onScan} onError={setCameraProblem} paused={notCard || found} />
        ) : null}
      </View>
      {notCard ? <Text style={styles.error}>Not an ACAC card</Text> : null}
      <Button label="Back to members" secondary onPress={() => goBack(router)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12, maxWidth: 520, width: '100%', alignSelf: 'center' },
  heading: { fontSize: 24, fontWeight: '700' },
  camera: { flex: 1, minHeight: 300, borderRadius: 12, overflow: 'hidden', backgroundColor: '#000' },
  error: { color: '#b00020', fontSize: 20, fontWeight: '700', textAlign: 'center' },
});
