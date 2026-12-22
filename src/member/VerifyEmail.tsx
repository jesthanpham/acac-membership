import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/ui/form';
import { LiveRegion } from '@/ui/LiveRegion';
import { color, hairline, radius, space, type } from '@/ui/theme';
import type { useEmailVerification } from './useEmailVerification';

/** An optional shortcut for people on the paid list. Quieter than the payment line above it: most members don't need it. */
export function VerifyEmail({ address, verification }: { address?: string; verification: ReturnType<typeof useEmailVerification> }) {
  const { sent, error, waiting, resend } = verification;
  return (
    <View style={styles.box}>
      <Text style={styles.text}>Already paid this year? Confirm your email and your card turns on by itself.</Text>
      {address ? <Text style={styles.quiet}>Signed in as {address}</Text> : null}
      <Button variant="quiet" compact label="Resend email" disabled={waiting} onPress={() => void resend()} style={styles.button} />
      <LiveRegion gap={space.xs}>{sent ? <Text style={styles.quiet}>Sent. Check your inbox and your spam folder.</Text> : null}</LiveRegion>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: hairline, borderColor: color.lineCard, borderRadius: radius.lg, backgroundColor: color.surface, padding: space.md, gap: space.xs },
  text: { ...type.small, color: color.ink },
  quiet: { ...type.small, color: color.muted },
  button: { marginLeft: -space.lg },
  error: { ...type.smallStrong, color: color.error },
});
