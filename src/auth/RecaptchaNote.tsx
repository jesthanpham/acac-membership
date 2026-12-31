import { StyleSheet, Text } from 'react-native';
import { usesRecaptcha } from '@/firebase';
import { color, type } from '@/ui/theme';

/** Google lets a site hide the reCAPTCHA badge, as App Check does, only if the site says this instead. */
export function RecaptchaNote() {
  return usesRecaptcha ? <Text style={styles.note}>This site is protected by reCAPTCHA.</Text> : null;
}

const styles = StyleSheet.create({
  note: { ...type.small, color: color.muted, textAlign: 'center' },
});
