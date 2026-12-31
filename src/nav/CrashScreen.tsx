import type { ErrorBoundaryProps } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { signOutNow } from '@/auth/useSession';
import { isChunkLoadError, recoverFromChunkError } from '@/pwa/chunkRecovery';
import { applyUpdate } from '@/pwa/updates';
import { reportFailure } from '@/report/reportFailure';
import { Button } from '@/ui/form';
import { color, space, type, width } from '@/ui/theme';

/** Shown in place of the whole app when a screen throws. */
export function CrashScreen({ error, retry }: ErrorBoundaryProps) {
  const [recovering] = useState(() => recoverFromChunkError(error)); // reloads at most once, however often it is asked
  useEffect(() => {
    if (!recovering) reportFailure('crash', error);
  }, [error, recovering]);
  const [signOutFailed, setSignOutFailed] = useState(false);

  const reload = () => {
    if (Platform.OS === 'web') applyUpdate();
    else void retry();
  };
  const signOut = async () => {
    try {
      await signOutNow();
      reload();
    } catch {
      setSignOutFailed(true);
    }
  };

  if (recovering) return <View style={styles.page} />; // reloading right away
  // A screen's file didn't download, and reloading once didn't help. That is the connection, not the account.
  if (isChunkLoadError(error)) {
    return (
      <View style={styles.page}>
        <View style={styles.column}>
          <Text accessibilityRole="header" style={styles.title}>
            Couldn&apos;t load this page
          </Text>
          <Text style={styles.text}>Check your connection, then reload.</Text>
          <Button label="Reload" onPress={reload} />
        </View>
      </View>
    );
  }
  return (
    <View style={styles.page}>
      <View style={styles.column}>
        <Text accessibilityRole="header" style={styles.title}>
          Something went wrong
        </Text>
        <Text style={styles.text}>Reload the app. If it keeps happening, sign out and back in.</Text>
        <Button label="Reload" onPress={reload} />
        <Button label="Sign out" variant="secondary" onPress={() => void signOut()} />
        {signOutFailed ? (
          <Text accessibilityRole="alert" style={styles.text}>
            Couldn&apos;t sign out. Try again.
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.paper, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  column: { width: '100%', maxWidth: width.form, gap: space.lg },
  title: { ...type.title, color: color.ink },
  text: { ...type.body, color: color.muted },
});
