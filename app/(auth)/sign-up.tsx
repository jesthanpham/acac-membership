import { useState } from 'react';
import { EmailField, emailProblem, NameField, nameProblem, newPasswordProblem, PasswordField } from '@/auth/fields';
import { SelfieField } from '@/auth/SelfieField';
import { useSubmit } from '@/auth/useSubmit';
import { preparePhoto } from '@/data/photos';
import { createAccount } from '@/data/users';
import { normalizeEmail } from '@/domain/email';
import { Button } from '@/ui/form';
import { FormScreen, Notice, TextLink } from '@/ui/kit';
import { useInvalidFocus } from '@/ui/useInvalidFocus';
import { useSelfie } from '@/ui/useSelfie';

export default function SignUp() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const selfie = useSelfie();
  const { photo } = selfie;
  const [tried, setTried] = useState(false);
  const problems = { name: nameProblem(name), email: emailProblem(email), password: newPasswordProblem(password) };

  const { field, focusInvalid } = useInvalidFocus<keyof typeof problems>();

  const { busy, error, submit } = useSubmit(async () => {
    setTried(true);
    if (focusInvalid(problems)) return;
    const file = photo ? await preparePhoto(photo.uri, photo) : null;
    await createAccount({ name, email: normalizeEmail(email), password, photo: file });
    // The root layout moves the new member to their card once the session loads.
  }, "Couldn't create your account. Check your connection and try again.");
  const send = () => void submit();

  return (
    <FormScreen title="Join ACAC">
      <NameField ref={field('name')} value={name} onChangeText={setName} error={tried ? problems.name : null} onSubmit={send} />
      <EmailField ref={field('email')} value={email} onChangeText={setEmail} error={tried ? problems.email : null} onSubmit={send} />
      <PasswordField ref={field('password')} isNew value={password} onChangeText={setPassword} error={tried ? problems.password : null} onSubmit={send} />
      <SelfieField selfie={selfie} disabled={busy} hint="Your card needs a photo. Camera not working? Join now and add it later." />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button label="Join ACAC" busy={busy} onPress={send} />
      <TextLink href="/sign-in">Already have an account? Sign in</TextLink>
    </FormScreen>
  );
}
