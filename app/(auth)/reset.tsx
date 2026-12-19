import { sendPasswordResetEmail } from 'firebase/auth';
import { useState } from 'react';
import { authErrorMessage } from '@/data/users';
import { isEmail, normalizeEmail } from '@/domain/email';
import { auth } from '@/firebase';
import { Button, Field } from '@/ui/form';
import { FormScreen, Notice, TextLink } from '@/ui/kit';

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
    <FormScreen title="Reset password">
      <Field placeholder="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {sent ? <Notice>Check your email for a reset link.</Notice> : null}
      <Button label="Send reset link" onPress={submit} disabled={busy || !isEmail(normalizeEmail(email))} />
      <TextLink href="/sign-in">Back to sign in</TextLink>
    </FormScreen>
  );
}
