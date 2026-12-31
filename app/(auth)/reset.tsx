import { sendPasswordResetEmail } from 'firebase/auth';
import { useState } from 'react';
import { EmailField, emailProblem } from '@/auth/fields';
import { useSubmit } from '@/auth/useSubmit';
import { normalizeEmail } from '@/domain/email';
import { auth } from '@/firebase';
import { Button } from '@/ui/form';
import { FormScreen, LiveRegion, Notice, TextLink } from '@/ui/kit';
import { useInvalidFocus } from '@/ui/useInvalidFocus';

export default function Reset() {
  const [email, setEmail] = useState('');
  const [tried, setTried] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const problem = emailProblem(email);

  const { field, focusInvalid } = useInvalidFocus<'email'>();

  const { busy, error, submit } = useSubmit('passwordReset', async () => {
    setTried(true);
    setSentTo(null);
    if (focusInvalid({ email: problem })) return;
    const address = normalizeEmail(email);
    await sendPasswordResetEmail(auth, address).catch((e) => {
      // Same answer whether or not the account exists, so this page can't be used to find out who is a member.
      if (e?.code !== 'auth/user-not-found') throw e;
    });
    setSentTo(address);
  }, "Couldn't send the reset link. Check your connection and try again.");
  const send = () => void submit();

  return (
    <FormScreen title="Reset password" intro="We'll email you a link to set a new one.">
      <EmailField ref={field('email')} value={email} onChangeText={setEmail} error={tried ? problem : null} onSubmit={send} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <LiveRegion>{sentTo ? <Notice tone="success">{`If ${sentTo} has an account, a reset link is on its way. Check your spam folder too.`}</Notice> : null}</LiveRegion>
      <Button label="Send reset link" busy={busy} onPress={send} />
      <TextLink href="/sign-in">Back to sign in</TextLink>
    </FormScreen>
  );
}
