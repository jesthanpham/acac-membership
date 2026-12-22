import { createElement, useId, type ChangeEvent, type CSSProperties } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Field } from '@/ui/form';
import { color, hairline, radius, space, touch, type } from '@/ui/theme';

/** A day as "YYYY-MM-DD", or empty. On the web it is the browser's own date picker; elsewhere a text field. */
export function DateField({ label, value, onChange, error }: { label: string; value: string; onChange: (date: string) => void; error?: string | null }) {
  const id = useId();
  if (Platform.OS !== 'web') {
    return <Field label={label} value={value} onChangeText={onChange} error={error} placeholder="YYYY-MM-DD" accessibilityLabel={label} autoCapitalize="none" autoCorrect={false} />;
  }
  return (
    <View style={styles.field}>
      <Text aria-hidden style={styles.label}>
        {label}
      </Text>
      {/* React Native Web's TextInput drops `type`, so this is a plain input that looks like Field. */}
      {createElement('input', {
        type: 'date',
        value,
        'aria-label': label,
        'aria-invalid': !!error,
        'aria-describedby': error ? id : undefined,
        onChange: (e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value),
        style: { ...inputStyle, borderColor: error ? color.error : color.lineStrong },
      })}
      {error ? (
        <Text nativeID={id} accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}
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
