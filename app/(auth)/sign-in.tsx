import { signInWithEmailAndPassword } from 'firebase/auth';
import { useState } from 'react';
import { EmailField, emailProblem, PasswordField } from '@/auth/fields';
import { RecaptchaNote } from '@/auth/RecaptchaNote';
import { useSubmit } from '@/auth/useSubmit';
import { normalizeEmail } from '@/domain/email';
import { auth } from '@/firebase';
import { Button } from '@/ui/form';
import { FormScreen, Notice, TextLink } from '@/ui/kit';
import { useInvalidFocus } from '@/ui/useInvalidFocus';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [tried, setTried] = useState(false);
  const problems = { email: emailProblem(email), password: password ? null : 'Enter your password.' };

  const { field, focusInvalid } = useInvalidFocus<keyof typeof problems>();

  const { busy, error, submit } = useSubmit('signIn', async () => {
    setTried(true);
    if (focusInvalid(problems)) return;
    await signInWithEmailAndPassword(auth, normalizeEmail(email), password);
  }, "Couldn't sign you in. Check your connection and try again.");
  const send = () => void submit();

  return (
    <FormScreen title="Sign in">
      <EmailField ref={field('email')} value={email} onChangeText={setEmail} error={tried ? problems.email : null} onSubmit={send} />
      <PasswordField ref={field('password')} value={password} onChangeText={setPassword} error={tried ? problems.password : null} onSubmit={send} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button label="Sign in" busy={busy} onPress={send} />
      <TextLink href="/reset">Forgot password?</TextLink>
      <TextLink href="/sign-up">Join ACAC</TextLink>
      <RecaptchaNote />
    </FormScreen>
  );
}
