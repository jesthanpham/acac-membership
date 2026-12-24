import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/ui/form';
import { Icon } from '@/ui/Icon';
import { color, space, type } from '@/ui/theme';

/** Why the scanner has no picture: the camera is blocked, or it is missing, busy or broken. */
export type CameraProblem = 'permission' | 'camera';

const MESSAGES: Record<CameraProblem, { text: string; help: string }> = {
  permission: {
    text: 'Camera access is blocked. Allow the camera for this site in your browser settings, then tap Retry.',
    help: 'On iPhone: open Settings, then Safari (under Apps on newer iPhones), then Camera, and choose Ask or Allow.',
  },
  camera: {
    text: 'Could not start the camera. Close any other app that is using it, then tap Retry.',
    help: 'Still nothing? Close this app or tab completely and open it again.',
  },
};

/** Shown in place of the scanner, so Retry mounts a new one and asks for the camera again. */
export function CameraError({ problem, onRetry }: { problem: CameraProblem; onRetry: () => void }) {
  const { text, help } = MESSAGES[problem];
  return (
    <View style={styles.box}>
      <Icon name="camera" size={32} tint={color.onDark} />
      <View accessibilityRole="alert" style={styles.words}>
        <Text style={styles.message}>{text}</Text>
        <Text style={styles.help}>{help}</Text>
      </View>
      <Button label="Retry" variant="secondary" compact style={styles.retry} onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.lg },
  words: { gap: space.sm },
  message: { ...type.lead, color: color.onDark, textAlign: 'center' },
  help: { ...type.body, color: color.onDark, textAlign: 'center' },
  retry: { alignSelf: 'center' },
});
