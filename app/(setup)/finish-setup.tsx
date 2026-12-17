import { useState } from 'react';
import { Image, Text, View } from 'react-native';
import { signOutNow } from '@/auth/useSession';
import { preparePhoto } from '@/data/photos';
import { authErrorMessage, saveProfile } from '@/data/users';
import { auth } from '@/firebase';
import { Button, Field, formStyles } from '@/ui/form';
import { useSelfie } from '@/ui/useSelfie';

// Shown when someone is signed in but their profile was never saved (e.g. sign-up was interrupted).
export default function FinishSetup() {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selfie = useSelfie();
  const ready = name.trim().length > 0 && selfie.uri !== null;

  async function submit() {
    const user = auth.currentUser;
    if (!ready || !selfie.uri || !user?.email) return;
    setBusy(true);
    setError(null);
    try {
      const photo = await preparePhoto(selfie.uri);
      await saveProfile({ uid: user.uid, name, email: user.email, photo });
      // The session picks up the new profile and moves on by itself.
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={formStyles.screen}>
      <Text accessibilityRole="header" style={formStyles.heading}>
        Finish setting up
      </Text>
      {selfie.uri ? <Image source={{ uri: selfie.uri }} style={formStyles.preview} accessibilityLabel="Your selfie" /> : null}
      <Button secondary label={selfie.uri ? 'Retake selfie' : 'Take selfie'} onPress={selfie.take} disabled={busy} />
      <Field placeholder="Full name" value={name} onChangeText={setName} autoComplete="name" maxLength={100} />
      {error ?? selfie.error ? <Text style={formStyles.error}>{error ?? selfie.error}</Text> : null}
      <Button label={busy ? 'Saving…' : 'Save'} onPress={submit} disabled={!ready || busy} />
      <Button secondary label="Sign out" onPress={() => void signOutNow()} />
    </View>
  );
}
