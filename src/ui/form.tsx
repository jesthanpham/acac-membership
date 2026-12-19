import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { color, radius, space, touch, type } from './theme';

/**
 * A text input with a visible label above it. The label is `label`, else the accessibilityLabel, else the
 * placeholder. The placeholder stays on the input, but is hidden when it would only repeat the label, so a
 * field never shows the same word twice. Screen readers get the label as the input's name.
 */
export function Field({ label, style, ...props }: TextInputProps & { label?: string }) {
  const [focused, setFocused] = useState(false);
  const name = props.accessibilityLabel ?? props.placeholder;
  const shown = label ?? name;
  const repeats = !!props.placeholder && props.placeholder.trim().toLowerCase() === shown?.trim().toLowerCase();
  return (
    <View style={styles.field}>
      {shown ? (
        <Text aria-hidden style={styles.label}>
          {shown}
        </Text>
      ) : null}
      <TextInput
        placeholderTextColor={repeats ? 'transparent' : color.muted}
        {...props}
        accessibilityLabel={name ?? shown}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        style={[styles.input, focused && styles.inputFocused, props.multiline && styles.multiline, style]}
      />
    </View>
  );
}

export function Button({
  label,
  onPress,
  disabled,
  secondary,
  compact,
  style,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
  /** Fits its label instead of filling the row. Still 48px tall. */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        secondary ? styles.secondary : styles.primary,
        pressed && (secondary ? styles.secondaryPressed : styles.primaryPressed),
        compact && styles.compact,
        disabled && styles.disabled,
        style,
      ]}
    >
      <Text style={[styles.buttonText, secondary ? styles.secondaryText : styles.primaryText]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.xs + 2 },
  label: { ...type.smallStrong, color: color.ink },
  input: {
    ...type.body,
    fontSize: 17,
    minHeight: touch,
    borderWidth: 2,
    borderColor: color.lineStrong,
    borderRadius: radius.md,
    paddingHorizontal: space.md + 2,
    paddingVertical: space.sm + 2,
    backgroundColor: color.surface,
    color: color.ink,
  },
  inputFocused: { borderColor: color.brand },
  multiline: { minHeight: 132, textAlignVertical: 'top' },
  button: { minHeight: touch, borderRadius: radius.md, paddingHorizontal: space.xl, paddingVertical: space.sm, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: color.brand, borderWidth: 2, borderColor: color.brand },
  primaryPressed: { backgroundColor: color.brandPressed, borderColor: color.brandPressed },
  secondary: { backgroundColor: 'transparent', borderWidth: 2, borderColor: color.brand },
  secondaryPressed: { backgroundColor: color.mint },
  compact: { alignSelf: 'flex-start' },
  disabled: { opacity: 0.45 },
  buttonText: { ...type.button },
  primaryText: { color: color.onDark },
  secondaryText: { color: color.forest },
});
