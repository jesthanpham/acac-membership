import { Link } from 'expo-router';
import { useState } from 'react';
import { Image, Text, View } from 'react-native';
import { useSession } from '@/auth/useSession';
import { preparePhoto } from '@/data/photos';
import { authErrorMessage, submitNewPhoto } from '@/data/users';
import { Button, formStyles } from '@/ui/form';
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
    <View style={formStyles.screen}>
      <Text accessibilityRole="header" style={formStyles.heading}>
        New photo
      </Text>
      <Text>Your card keeps your current photo until an exec approves the new one.</Text>
      {waiting ? <Text style={formStyles.info}>Your new photo is waiting for an exec to approve it.</Text> : null}
      {selfie.uri ? <Image source={{ uri: selfie.uri }} style={formStyles.preview} accessibilityLabel="Your new selfie" /> : null}
      <Button secondary label={selfie.uri ? 'Retake selfie' : 'Take selfie'} onPress={selfie.take} disabled={busy} />
      {error ?? selfie.error ? <Text style={formStyles.error}>{error ?? selfie.error}</Text> : null}
      <Button label={busy ? 'Sending…' : 'Submit photo'} onPress={submit} disabled={!selfie.uri || busy} />
      <Link href="/" style={formStyles.link}>
        Back to my card
      </Link>
    </View>
  );
}
