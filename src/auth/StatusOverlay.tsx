import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/ui/form';
import { CardSkeleton, Icon, TextButton } from '@/ui/kit';
import { color, space, type, width } from '@/ui/theme';
import { retrySession, signOutNow, useSession } from './useSession';

/** After this long on the spinner, offer a way out (e.g. a stuck profile load on a bad connection). */
export const SPINNER_SIGN_OUT_MS = 5000;
/** How long Retry looks busy. The overlay goes away by itself once the server answers. */
const RETRY_BUSY_MS = 3000;

export function StatusOverlay({ spinner, serverError }: { spinner: boolean; serverError: boolean }) {
  const { uid } = useSession();
  const [slow, setSlow] = useState(false);
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    if (!spinner) return;
    const t = setTimeout(() => setSlow(true), SPINNER_SIGN_OUT_MS);
    return () => {
      clearTimeout(t);
      setSlow(false);
    };
  }, [spinner]);
  useEffect(() => {
    if (!retrying) return;
    const t = setTimeout(() => setRetrying(false), RETRY_BUSY_MS);
    return () => clearTimeout(t);
  }, [retrying]);

  if (!spinner && !serverError) return null;
  const signOut = <TextButton label="Sign out" tone="muted" onPress={() => void signOutNow()} />;
  return (
    <View style={styles.cover}>
      {serverError ? (
        <>
          <Icon name="offline" size={40} tint={color.brand} />
          <View>
            <Text accessibilityRole="alert" style={styles.title}>
              Can&apos;t reach the server. Retrying…
            </Text>
            <Text style={styles.hint}>Check your connection.</Text>
          </View>
          <Button
            label="Retry"
            busy={retrying}
            style={styles.retry}
            onPress={() => {
              setRetrying(true);
              retrySession();
            }}
          />
          {signOut}
        </>
      ) : (
        <>
          {/* Someone is signed in, so their card is most likely what comes next. */}
          {uid ? (
            <View style={styles.card}>
              <CardSkeleton label="Loading" />
            </View>
          ) : (
            <ActivityIndicator size="large" color={color.brand} accessibilityLabel="Loading" />
          )}
          {slow ? (
            <View>
              <Text style={styles.hint}>This is taking a while. Check your connection.</Text>
              {signOut}
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: color.paper, alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.lg },
  card: { width: '100%', maxWidth: width.card },
  retry: { width: '100%', maxWidth: 240 },
  title: { ...type.lead, color: color.ink, textAlign: 'center' },
  hint: { ...type.body, color: color.muted, textAlign: 'center' },
});
