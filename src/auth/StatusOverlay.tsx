import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/ui/form';
import { color, space, type } from '@/ui/theme';
import { signOutNow } from './useSession';

/** After this long on the spinner, offer a way out (e.g. a stuck profile load on bad Wi-Fi). */
export const SPINNER_SIGN_OUT_MS = 5000;

export function StatusOverlay({ spinner, serverError }: { spinner: boolean; serverError: boolean }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!spinner) return;
    const t = setTimeout(() => setSlow(true), SPINNER_SIGN_OUT_MS);
    return () => {
      clearTimeout(t);
      setSlow(false);
    };
  }, [spinner]);

  if (!spinner && !serverError) return null;
  return (
    <View style={styles.cover}>
      {serverError ? (
        <>
          <Text style={styles.text}>Can&apos;t reach the server. Retrying…</Text>
          <Button label="Sign out" onPress={() => void signOutNow()} secondary compact style={styles.out} />
        </>
      ) : (
        <>
          <ActivityIndicator size="large" color={color.brand} accessibilityLabel="Loading" />
          {slow ? <Button label="Sign out" onPress={() => void signOutNow()} secondary compact style={styles.out} /> : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: color.paper, alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xl },
  out: { alignSelf: 'center' },
  text: { ...type.lead, color: color.ink, textAlign: 'center' },
});
