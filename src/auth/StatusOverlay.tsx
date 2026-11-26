import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/ui/form';
import { signOutNow } from './useSession';

export function StatusOverlay({ spinner, serverError }: { spinner: boolean; serverError: boolean }) {
  if (!spinner && !serverError) return null;
  return (
    <View style={styles.cover}>
      {serverError ? (
        <>
          <Text style={styles.text}>Can&apos;t reach the server. Retrying…</Text>
          <Button label="Sign out" onPress={() => void signOutNow()} secondary />
        </>
      ) : (
        <ActivityIndicator size="large" accessibilityLabel="Loading" />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 20 },
  text: { fontSize: 17, textAlign: 'center' },
});
