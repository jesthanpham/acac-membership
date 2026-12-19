import { useState } from 'react';
import { Image } from 'react-native';
import { useSession } from '@/auth/useSession';
import { preparePhoto } from '@/data/photos';
import { authErrorMessage, submitNewPhoto } from '@/data/users';
import { Button } from '@/ui/form';
import { FormScreen, Notice, selfiePreview, TextLink } from '@/ui/kit';
import { useSelfie } from '@/ui/useSelfie';

export default function NewPhoto() {
  const { user, uid } = useSession();
  const selfie = useSelfie();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const waiting = sent || !!user?.pendingPhotoPath;

  async function submit() {
    if (!selfie.uri || !uid) return;
    setBusy(true);
    setError(null);
    try {
      await submitNewPhoto(uid, await preparePhoto(selfie.uri));
      setSent(true);
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormScreen title="New photo" intro="Your card keeps your current photo until an exec approves the new one.">
      {waiting ? <Notice>Your new photo is waiting for an exec to approve it.</Notice> : null}
      {selfie.uri ? <Image source={{ uri: selfie.uri }} style={selfiePreview} accessibilityLabel="Your new selfie" /> : null}
      <Button secondary label={selfie.uri ? 'Retake selfie' : 'Take selfie'} onPress={selfie.take} disabled={busy} />
      {error ?? selfie.error ? <Notice tone="error">{error ?? selfie.error}</Notice> : null}
      <Button label={busy ? 'Sending…' : 'Submit photo'} onPress={submit} disabled={!selfie.uri || busy} />
      <TextLink href="/">Back to my card</TextLink>
    </FormScreen>
  );
}
