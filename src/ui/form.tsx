import { Pressable, StyleSheet, Text, TextInput, type TextInputProps } from 'react-native';

/**
 * A text input. The placeholder doubles as its accessible name unless an accessibilityLabel is given, since
 * the forms have no visible labels and a placeholder alone is not reliably announced by screen readers.
 * The placeholder grey meets WCAG AA contrast (4.5:1) on the white field.
 */
export function Field(props: TextInputProps) {
  return (
    <TextInput
      placeholderTextColor="#6e6e6e"
      {...props}
      accessibilityLabel={props.accessibilityLabel ?? props.placeholder}
      style={[styles.input, props.style]}
    />
  );
}

export function Button({
  label,
  onPress,
  disabled,
  secondary,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, secondary && styles.secondary, disabled && styles.disabled]}
    >
      <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text>
    </Pressable>
  );
}

export const formStyles = StyleSheet.create({
  screen: { flex: 1, padding: 20, gap: 12, maxWidth: 480, width: '100%', alignSelf: 'center', justifyContent: 'center' },
  heading: { fontSize: 28, fontWeight: '700' },
  error: { color: '#b00020', fontSize: 15 },
  info: { color: '#1b5e20', fontSize: 15 },
  link: { color: '#0b57d0', fontSize: 16, paddingVertical: 8, textAlign: 'center' },
  preview: { width: 160, height: 160, borderRadius: 80, alignSelf: 'center' },
});

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderColor: '#bbb', borderRadius: 8, padding: 14, fontSize: 17, backgroundColor: '#fff', color: '#000' },
  button: { backgroundColor: '#111', borderRadius: 8, padding: 16, alignItems: 'center' },
  secondary: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#111' },
  disabled: { opacity: 0.4 },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  secondaryText: { color: '#111' },
});
