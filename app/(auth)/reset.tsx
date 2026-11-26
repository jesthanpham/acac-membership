import { Link } from 'expo-router';
import { sendPasswordResetEmail } from 'firebase/auth';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { authErrorMessage } from '@/data/users';
import { isEmail, normalizeEmail } from '@/domain/email';
import { auth } from '@/firebase';
import { Button, Field, formStyles } from '@/ui/form';

export default function Reset() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await sendPasswordResetEmail(auth, normalizeEmail(email));
      setSent(true);
    } catch (e) {
      setError(authErrorMessage(e));
    }
    setBusy(false);
  }

  return (
    <View style={formStyles.screen}>
      <Text accessibilityRole="header" style={formStyles.heading}>
        Reset password
      </Text>
      <Field placeholder="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" />
      {error ? <Text style={formStyles.error}>{error}</Text> : null}
      {sent ? <Text style={formStyles.info}>Check your email for a reset link.</Text> : null}
      <Button label="Send reset link" onPress={submit} disabled={busy || !isEmail(normalizeEmail(email))} />
      <Link href="/sign-in" style={formStyles.link}>Back to sign in</Link>
    </View>
  );
}
