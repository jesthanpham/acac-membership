import { useIsFocused, useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { decodeMemberQr } from '@/domain/qr';
import { CameraError, type CameraProblem } from '@/scan/CameraError';
import { QrScanner } from '@/scan/QrScanner';
import { goBack } from '@/ui/goBack';
import { Notice, Page, ScreenHeader } from '@/ui/kit';
import { color, radius } from '@/ui/theme';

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
    <Page max={640}>
      <ScreenHeader title="Scan a member" back={{ label: 'Back to members', onPress: () => goBack(router) }} />
      <View style={styles.camera}>
        {cameraProblem ? (
          <CameraError problem={cameraProblem} onRetry={() => setCameraProblem(null)} />
        ) : focused ? (
          <QrScanner onScan={onScan} onError={setCameraProblem} paused={notCard || found} />
        ) : null}
      </View>
      {notCard ? <Notice tone="error">Not an ACAC card</Notice> : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  camera: { flex: 1, minHeight: 300, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: color.black },
});
