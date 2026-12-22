import { useState, type Ref } from 'react';
import { Pressable, StyleSheet, Text, View, type TextInputInstance, type TextInputProps } from 'react-native';
import { isEmail, normalizeEmail } from '@/domain/email';
import { Field } from '@/ui/form';
import { color, radius, space, touch, type } from '@/ui/theme';

const MIN_PASSWORD = 8;

export const nameProblem = (name: string) => (name.trim() ? null : 'Enter your full name.');
export const emailProblem = (email: string) =>
  !email.trim() ? 'Enter your email.' : isEmail(normalizeEmail(email)) ? null : "That doesn't look like an email address.";
export const newPasswordProblem = (password: string) => (password.length >= MIN_PASSWORD ? null : `Use at least ${MIN_PASSWORD} characters.`);

type Props = Pick<TextInputProps, 'value' | 'onChangeText'> & { ref?: Ref<TextInputInstance>; error?: string | null; onSubmit: () => void };

export function NameField({ onSubmit, ...props }: Props) {
  // 100 is the most the Firestore rules accept.
  return <Field {...props} placeholder="Full name" autoComplete="name" autoCapitalize="words" autoCorrect={false} maxLength={100} returnKeyType="go" onSubmitEditing={onSubmit} />;
}

export function EmailField({ onSubmit, ...props }: Props) {
  return (
    <Field
      {...props}
      placeholder="Email"
      autoComplete="email"
      inputMode="email"
      keyboardType="email-address"
      autoCapitalize="none"
      autoCorrect={false}
      returnKeyType="go"
      onSubmitEditing={onSubmit}
    />
  );
}

/** `isNew` asks the browser to suggest a password instead of filling in a saved one. */
export function PasswordField({ onSubmit, isNew, ...props }: Props & { isNew?: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <View>
      <Field
        {...props}
        placeholder="Password"
        hint={isNew ? `At least ${MIN_PASSWORD} characters` : undefined}
        secureTextEntry={!shown}
        autoComplete={isNew ? 'new-password' : 'current-password'}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="go"
        onSubmitEditing={onSubmit}
        style={styles.input}
      />
      <Pressable accessibilityRole="button" accessibilityLabel={shown ? 'Hide password' : 'Show password'} onPress={() => setShown((s) => !s)} style={styles.toggle}>
        <Text style={styles.toggleText}>{shown ? 'Hide' : 'Show'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  input: { paddingRight: space.xxxl },
  // Sits on the right end of the input, under the field's label.
  toggle: { position: 'absolute', right: 0, top: (type.smallStrong.lineHeight ?? 0) + space.xs, minHeight: touch, minWidth: touch, paddingHorizontal: space.md, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  toggleText: { ...type.smallStrong, color: color.brand },
});
