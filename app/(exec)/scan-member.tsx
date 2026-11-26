import { useIsFocused, useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { decodeMemberQr } from '@/domain/qr';
import { QrScanner } from '@/scan/QrScanner';
import { Button } from '@/ui/form';

export default function ScanMember() {
  const router = useRouter();
  const [notCard, setNotCard] = useState(false);
  const [found, setFound] = useState(false);
  const focused = useIsFocused();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  // The Stack keeps this screen mounted under the member detail: stay paused (camera released) until
  // focus returns. The cleanup runs when focus changes, so `found` clears only after a blur.
  useEffect(() => () => setFound(false), [focused]);

  const onScan = (text: string) => {
    if (!focused || notCard || found) return;
    const uid = decodeMemberQr(text);
    if (uid) {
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
        <QrScanner onScan={onScan} paused={notCard || found || !focused} />
      </View>
      {notCard ? <Text style={styles.error}>Not an ACAC card</Text> : null}
      <Button label="Back to members" secondary onPress={() => router.back()} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12, maxWidth: 520, width: '100%', alignSelf: 'center' },
  heading: { fontSize: 24, fontWeight: '700' },
  camera: { flex: 1, minHeight: 300, borderRadius: 12, overflow: 'hidden', backgroundColor: '#000' },
  error: { color: '#b00020', fontSize: 20, fontWeight: '700', textAlign: 'center' },
});
