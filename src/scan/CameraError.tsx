import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/ui/form';
import { color, space, type } from '@/ui/theme';

/** Why the scanner has no picture: the camera is blocked, or it is missing, busy or broken. */
export type CameraProblem = 'permission' | 'camera';

const MESSAGES: Record<CameraProblem, string> = {
  permission: 'Camera access is blocked. Allow the camera for this site in your browser settings, then tap Retry.',
  camera: 'Could not start the camera. Close any other app that is using it, then tap Retry.',
};

/** Shown in place of the scanner, so Retry mounts a new one and asks for the camera again. */
export function CameraError({ problem, onRetry }: { problem: CameraProblem; onRetry: () => void }) {
  return (
    <View style={styles.box}>
      <Text accessibilityLiveRegion="polite" style={styles.message}>{MESSAGES[problem]}</Text>
      <Button label="Retry" compact style={styles.retry} onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, justifyContent: 'center', gap: space.lg, padding: space.xl },
  message: { ...type.lead, color: color.onDark, textAlign: 'center' },
  retry: { alignSelf: 'center' },
});
