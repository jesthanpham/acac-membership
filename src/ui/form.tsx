import { useId, useState, type Ref } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputInstance, type TextInputProps, type ViewStyle } from 'react-native';
import { Icon, type IconName } from './Icon';
import { LiveRegion } from './LiveRegion';
import { color, hairline, radius, space, touch, type } from './theme';

/** What Pressable tells a style function. `hovered` only exists on the web. */
export type PressState = { pressed: boolean; hovered?: boolean };

/** Colour changes ease instead of snapping. Web only; there is no movement, so it is fine with reduced motion. */
export const ease = Platform.OS === 'web' ? ({ transitionProperty: 'background-color, border-color', transitionDuration: '120ms' } as object) : null;

/**
 * A text input with a visible label above it. The label is `label`, else the accessibilityLabel, else the
 * placeholder, and it is also the input's name for screen readers (accessibilityLabel wins there). The placeholder
 * stays on the input, but is hidden when it would only repeat the label, so a field never shows the same word twice.
 * - `error`: message under the input; also turns the border red and is announced
 * - `hint`: quiet help under the input, replaced by `error` when there is one
 * - `icon`: a leading icon, e.g. "search"
 * - `hideLabel`: keep the label for screen readers only; just for a search box, whose icon and placeholder say it
 */
export function Field({
  label,
  error,
  hint,
  icon,
  hideLabel,
  style,
  ...props
}: TextInputProps & { ref?: Ref<TextInputInstance>; label?: string; error?: string | null; hint?: string; icon?: IconName; hideLabel?: boolean }) {
  const [focused, setFocused] = useState(false);
  const noteId = useId();
  const shown = label ?? props.accessibilityLabel ?? props.placeholder;
  const repeats = !!props.placeholder && props.placeholder.trim().toLowerCase() === shown?.trim().toLowerCase();
  const note = error || hint;
  // Not in React Native's types, but react-native-web passes them to the input.
  const aria = { 'aria-invalid': !!error, 'aria-describedby': note ? noteId : undefined } as object;
  return (
    <View style={styles.field}>
      {shown && !hideLabel ? (
        <Text aria-hidden style={styles.label}>
          {shown}
        </Text>
      ) : null}
      <View>
        <TextInput
          placeholderTextColor={repeats ? 'transparent' : color.muted}
          {...aria}
          {...props}
          accessibilityLabel={props.accessibilityLabel ?? shown}
          onFocus={(e) => {
            setFocused(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            props.onBlur?.(e);
          }}
          style={[styles.input, icon && styles.inputWithIcon, focused && styles.inputFocused, !!error && styles.inputError, props.multiline && styles.multiline, style]}
        />
        {icon ? (
          <View pointerEvents="none" style={styles.inputIcon}>
            <Icon name={icon} size={18} tint={color.muted} />
          </View>
        ) : null}
      </View>
      <LiveRegion gap={space.xs}>
        {note ? (
          <Text nativeID={noteId} style={[styles.note, !!error && styles.noteError]}>
            {note}
          </Text>
        ) : null}
      </LiveRegion>
    </View>
  );
}

export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'destructive';

const LABEL = {
  primary: color.onDark,
  secondary: color.ink,
  quiet: color.brand,
  destructive: color.onDark,
} as const;

/**
 * - `variant`: "primary" (default), "secondary" (outlined), "quiet" (text only) or "destructive" (red)
 * - `busy`: shows a spinner and ignores presses, but keeps its colour so it does not look unavailable
 * - `icon`: a leading icon
 * - `compact`: fits its label instead of filling the row. Still 44px tall.
 */
export function Button({
  label,
  onPress,
  disabled,
  variant = 'primary',
  busy = false,
  icon,
  compact,
  accessibilityLabel = label,
  style,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: ButtonVariant;
  busy?: boolean;
  icon?: IconName;
  compact?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const off = !!disabled && !busy;
  const tint = off ? color.disabledText : LABEL[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      aria-busy={busy}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed, hovered }: PressState) => [
        styles.button,
        ease,
        styles[variant],
        !!hovered && HOVERED[variant],
        pressed && PRESSED[variant],
        compact && styles.compact,
        off && (variant === 'quiet' ? styles.quiet : styles.disabled),
        style,
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={tint} /> : icon ? <Icon name={icon} size={18} tint={tint} /> : null}
      <Text style={[styles.buttonText, { color: tint }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.xs },
  label: { ...type.smallStrong, color: color.ink },
  input: {
    ...type.body,
    minHeight: touch,
    borderWidth: hairline,
    borderColor: color.lineStrong,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    backgroundColor: color.surface,
    color: color.ink,
  },
  inputWithIcon: { paddingLeft: space.xxl },
  inputIcon: { position: 'absolute', left: space.md, top: (touch - 18) / 2 },
  inputFocused: { borderColor: color.brand },
  inputError: { borderColor: color.error },
  multiline: { minHeight: 132, textAlignVertical: 'top' },
  note: { ...type.small, color: color.muted },
  noteError: { ...type.smallStrong, color: color.error },

  button: {
    minHeight: touch,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    borderRadius: radius.md,
    borderWidth: hairline,
    borderColor: 'transparent',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  primary: { backgroundColor: color.brand },
  secondary: { backgroundColor: color.surface, borderColor: color.lineStrong },
  quiet: { backgroundColor: 'transparent' },
  destructive: { backgroundColor: color.error },
  compact: { alignSelf: 'flex-start' },
  disabled: { backgroundColor: color.disabledBg, borderColor: color.disabledBg },
  buttonText: { ...type.bodyStrong, textAlign: 'center', flexShrink: 1 },
});

const HOVERED = StyleSheet.create({
  primary: { backgroundColor: color.brandHover },
  secondary: { backgroundColor: color.hover },
  quiet: { backgroundColor: color.hover },
  destructive: { backgroundColor: color.errorHover },
});
const PRESSED = StyleSheet.create({
  primary: { backgroundColor: color.brandPressed },
  secondary: { backgroundColor: color.pressed },
  quiet: { backgroundColor: color.pressed },
  destructive: { backgroundColor: color.errorPressed },
});
