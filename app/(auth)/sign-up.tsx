import { Link } from 'expo-router';
import { CameraType, launchCameraAsync, requestCameraPermissionsAsync } from 'expo-image-picker';
import { useState } from 'react';
import { Image, Text, View } from 'react-native';
import { preparePhoto } from '@/data/photos';
import { authErrorMessage, createAccount } from '@/data/users';
import { isEmail, normalizeEmail } from '@/domain/email';
import { Button, Field, formStyles } from '@/ui/form';

export default function SignUp() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cleanEmail = normalizeEmail(email);
  const ready = name.trim().length > 0 && isEmail(cleanEmail) && password.length >= 8 && photoUri !== null;

  async function takeSelfie() {
    setError(null);
    try {
      const perm = await requestCameraPermissionsAsync();
      if (!perm.granted) {
        setError('Camera access is needed for your selfie. Allow it in your browser settings and try again.');
        return;
      }
      const res = await launchCameraAsync({
        cameraType: CameraType.front,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 1,
      });
      if (!res.canceled && res.assets[0]) setPhotoUri(res.assets[0].uri);
    } catch {
      setError('Could not open the camera. Please try again.');
    }
  }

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
    <View style={formStyles.screen}>
      <Text accessibilityRole="header" style={formStyles.heading}>
        Join ACAC
      </Text>
      {photoUri ? <Image source={{ uri: photoUri }} style={formStyles.preview} accessibilityLabel="Your selfie" /> : null}
      <Button secondary label={photoUri ? 'Retake selfie' : 'Take selfie'} onPress={takeSelfie} disabled={busy} />
      <Field placeholder="Full name" value={name} onChangeText={setName} autoComplete="name" />
      <Field placeholder="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" />
      <Field placeholder="Password (8+ characters)" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
      {error ? <Text style={formStyles.error}>{error}</Text> : null}
      <Button label={busy ? 'Creating…' : 'Create account'} onPress={submit} disabled={!ready || busy} />
      <Link href="/sign-in" style={formStyles.link}>I already have an account</Link>
    </View>
  );
}
