import { Link } from 'expo-router';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { authErrorMessage } from '@/data/users';
import { normalizeEmail } from '@/domain/email';
import { auth } from '@/firebase';
import { Button, Field, formStyles } from '@/ui/form';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = !busy && !!email && !!password;

  async function submit() {
    if (!canSubmit) return; // Enter in the password field skips the button's disabled check
    setBusy(true);
    setError(null);
    try {
      await signInWithEmailAndPassword(auth, normalizeEmail(email), password);
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={formStyles.screen}>
      <Text accessibilityRole="header" style={formStyles.heading}>
        Sign in
      </Text>
      <Field placeholder="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" />
      <Field placeholder="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" returnKeyType="go" onSubmitEditing={() => void submit()} />
      {error ? <Text style={formStyles.error}>{error}</Text> : null}
      <Button label={busy ? 'Signing in…' : 'Sign in'} onPress={submit} disabled={!canSubmit} />
      <Link href="/sign-up" style={formStyles.link}>Create an account</Link>
      <Link href="/reset" style={formStyles.link}>Forgot password?</Link>
    </View>
  );
}
