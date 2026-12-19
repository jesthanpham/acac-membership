import { signInWithEmailAndPassword } from 'firebase/auth';
import { useState } from 'react';
import { authErrorMessage } from '@/data/users';
import { normalizeEmail } from '@/domain/email';
import { auth } from '@/firebase';
import { Button, Field } from '@/ui/form';
import { FormScreen, Notice, TextLink } from '@/ui/kit';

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
    <FormScreen title="Sign in">
      <Field placeholder="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" />
      <Field placeholder="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" returnKeyType="go" onSubmitEditing={() => void submit()} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button label={busy ? 'Signing in…' : 'Sign in'} onPress={submit} disabled={!canSubmit} />
      <TextLink href="/sign-up">Create an account</TextLink>
      <TextLink href="/reset">Forgot password?</TextLink>
    </FormScreen>
  );
}
