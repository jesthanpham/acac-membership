import { useState } from 'react';
import { Image } from 'react-native';
import { preparePhoto } from '@/data/photos';
import { authErrorMessage, createAccount } from '@/data/users';
import { isEmail, normalizeEmail } from '@/domain/email';
import { Button, Field } from '@/ui/form';
import { FormScreen, Notice, selfiePreview, TextLink } from '@/ui/kit';
import { useSelfie } from '@/ui/useSelfie';

export default function SignUp() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const selfie = useSelfie();
  const photoUri = selfie.uri;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cleanEmail = normalizeEmail(email);
  const ready = name.trim().length > 0 && isEmail(cleanEmail) && password.length >= 8 && photoUri !== null;

  async function submit() {
    if (!ready || !photoUri) return;
    setBusy(true);
    setError(null);
    try {
      const photo = await preparePhoto(photoUri);
      await createAccount({ name, email: cleanEmail, password, photo });
      // The root layout moves the new member to their card once the session loads.
    } catch (e) {
      setError(authErrorMessage(e));
      setBusy(false);
    }
  }

  return (
    <FormScreen title="Join ACAC">
      {photoUri ? <Image source={{ uri: photoUri }} style={selfiePreview} accessibilityLabel="Your selfie" /> : null}
      <Button secondary label={photoUri ? 'Retake selfie' : 'Take selfie'} onPress={selfie.take} disabled={busy} />
      <Field placeholder="Full name" value={name} onChangeText={setName} autoComplete="name" maxLength={100} />
      <Field placeholder="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" />
      <Field placeholder="Password (8+ characters)" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
      {error ?? selfie.error ? <Notice tone="error">{error ?? selfie.error}</Notice> : null}
      <Button label={busy ? 'Creating…' : 'Create account'} onPress={submit} disabled={!ready || busy} />
      <TextLink href="/sign-in">I already have an account</TextLink>
    </FormScreen>
  );
}
