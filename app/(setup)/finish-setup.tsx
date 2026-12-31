import { useState } from 'react';
import { NameField, nameProblem } from '@/auth/fields';
import { SelfieField } from '@/auth/SelfieField';
import { signOutNow } from '@/auth/useSession';
import { useSubmit } from '@/auth/useSubmit';
import { preparePhoto } from '@/data/photos';
import { saveProfile, sendVerification } from '@/data/users';
import { auth } from '@/firebase';
import { Button } from '@/ui/form';
import { FormScreen, Notice, TextButton } from '@/ui/kit';
import { useInvalidFocus } from '@/ui/useInvalidFocus';
import { useSelfie } from '@/ui/useSelfie';

// Shown when someone is signed in but their profile was never saved (e.g. sign-up was interrupted).
export default function FinishSetup() {
  const [name, setName] = useState('');
  const selfie = useSelfie();
  const { photo } = selfie;
  const [tried, setTried] = useState(false);
  const problem = nameProblem(name);

  const { field, focusInvalid } = useInvalidFocus<'name'>();

  const { busy, error, submit } = useSubmit('finishSetup', async () => {
    setTried(true);
    if (focusInvalid({ name: problem })) return;
    const user = auth.currentUser;
    if (!user?.email) throw { code: 'app/signed-out' };
    const file = photo ? await preparePhoto(photo.uri, photo) : null;
    await saveProfile({ uid: user.uid, name, email: user.email, photo: file });
    // Whatever interrupted sign-up also kept the confirmation email from going out.
    if (!user.emailVerified) void sendVerification(user);
    // The session picks up the new profile and moves on by itself.
  }, "Couldn't save your details. Check your connection and try again.");
  const send = () => void submit();

  return (
    <FormScreen title="Finish setting up" intro="Your account is ready. Your card still needs these.">
      <NameField ref={field('name')} value={name} onChangeText={setName} error={tried ? problem : null} onSubmit={send} />
      <SelfieField selfie={selfie} disabled={busy} hint="Camera not working? Finish now and add a photo later." />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button label="Finish" busy={busy} onPress={send} />
      <TextButton label="Sign out" tone="muted" onPress={() => void signOutNow()} />
    </FormScreen>
  );
}
