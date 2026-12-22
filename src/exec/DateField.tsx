import { createElement, useId, type ChangeEvent, type CSSProperties, type KeyboardEvent, type Ref } from 'react';
import { Platform, StyleSheet, Text, View, type TextInputInstance } from 'react-native';
import { Field } from '@/ui/form';
import { LiveRegion } from '@/ui/LiveRegion';
import { color, hairline, radius, space, touch, type } from '@/ui/theme';

/** A day as "YYYY-MM-DD", or empty. On the web it is the browser's own date picker; elsewhere a text field. */
export function DateField({ ref, label, value, onChange, onSubmit, error }: {
  ref?: Ref<{ focus: () => void }>;
  label: string;
  value: string;
  onChange: (date: string) => void;
  /** Enter was pressed. */
  onSubmit?: () => void;
  error?: string | null;
}) {
  const id = useId();
  if (Platform.OS !== 'web') {
    return <Field ref={ref as Ref<TextInputInstance>} label={label} value={value} onChangeText={onChange} onSubmitEditing={onSubmit} error={error} placeholder="YYYY-MM-DD" autoCapitalize="none" autoCorrect={false} />;
  }
  return (
    <View style={styles.field}>
      <Text aria-hidden style={styles.label}>
        {label}
      </Text>
      {/* React Native Web's TextInput drops `type`, so this is a plain input that looks like Field. */}
      {createElement('input', {
        ref,
        type: 'date',
        value,
        'aria-label': label,
        'aria-invalid': !!error,
        'aria-describedby': error ? id : undefined,
        onChange: (e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value),
        onKeyDown: (e: KeyboardEvent) => {
          if (e.key === 'Enter') onSubmit?.();
        },
        style: { ...inputStyle, borderColor: error ? color.error : color.lineStrong },
      })}
      <LiveRegion gap={space.xs}>
        {error ? (
          <Text nativeID={id} style={styles.error}>
            {error}
          </Text>
        ) : null}
      </LiveRegion>
    </View>
  );
}

const inputStyle: CSSProperties = {
  appearance: 'none', // Safari on iPhone otherwise ignores the size and border
  boxSizing: 'border-box',
  width: '100%',
  minWidth: 0,
  minHeight: touch,
  margin: 0,
  padding: `${space.sm}px ${space.md}px`,
  borderWidth: hairline,
  borderStyle: 'solid',
  borderRadius: radius.sm,
  backgroundColor: color.surface,
  color: color.ink,
  fontFamily: type.body.fontFamily,
  fontSize: type.body.fontSize,
  lineHeight: `${type.body.lineHeight}px`,
  textAlign: 'left',
};

const styles = StyleSheet.create({
  field: { gap: space.xs },
  label: { ...type.smallStrong, color: color.ink },
  error: { ...type.smallStrong, color: color.error },
});
