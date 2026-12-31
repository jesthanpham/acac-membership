import { useRouter } from 'expo-router';
import { useState } from 'react';
import { SelfieField } from '@/auth/SelfieField';
import { useSession } from '@/auth/useSession';
import { useSubmit } from '@/auth/useSubmit';
import { preparePhoto } from '@/data/photos';
import { submitNewPhoto } from '@/data/users';
import { Button } from '@/ui/form';
import { goBack } from '@/ui/goBack';
import { LiveRegion, Notice, ScreenHeader, ScrollPage } from '@/ui/kit';
import { width } from '@/ui/theme';
import { useSelfie } from '@/ui/useSelfie';

export default function ChangePhoto() {
  const router = useRouter();
  const { user, uid } = useSession();
  const selfie = useSelfie();
  const { photo } = selfie;
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState(false);

  const { busy, error, submit } = useSubmit('sendPhoto', async () => {
    setTried(true);
    if (!photo || !uid) return;
    await submitNewPhoto(uid, await preparePhoto(photo.uri, photo));
    selfie.clear();
    setTried(false);
    setSent(true);
  }, "Couldn't send your photo. Try again.");

  return (
    <ScrollPage max={width.form}>
      <ScreenHeader
        title="Change photo"
        sub={user?.photoPath ? 'Your card keeps the current photo until an exec approves the new one.' : 'Your photo goes on your card once an exec approves it.'}
        back={{ label: 'Back to my card', onPress: () => goBack(router, '/') }}
      />
      <LiveRegion>
        {photo ? null : sent ? (
          <Notice tone="success">Sent. Photo waiting for approval.</Notice>
        ) : user?.pendingPhotoPath ? (
          <Notice>Photo waiting for approval. Sending another one replaces it.</Notice>
        ) : null}
      </LiveRegion>
      <SelfieField selfie={selfie} disabled={busy} error={tried && !photo ? 'Take a selfie or choose a photo first.' : null} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button label="Send for approval" busy={busy} onPress={() => void submit()} />
    </ScrollPage>
  );
}
