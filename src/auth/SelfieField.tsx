import { Image, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/ui/form';
import { Notice } from '@/ui/kit';
import { NoPhoto } from '@/ui/NoPhoto';
import { color, photo as photoSize, radius, space, type } from '@/ui/theme';
import type { useSelfie } from '@/ui/useSelfie';

/**
 * The picked photo (or the grey head and shoulders), with the camera and the library as two ways to get one.
 * - `hint`: a quiet line under the picture
 * - `error`: what is wrong with leaving it like this; a problem with the camera or file is shown by itself
 */
export function SelfieField({ selfie, disabled, hint, error }: { selfie: ReturnType<typeof useSelfie>; disabled?: boolean; hint?: string; error?: string | null }) {
  const { photo } = selfie;
  const problem = selfie.error ?? error;
  return (
    <View style={styles.field}>
      {photo ? (
        <Image source={{ uri: photo.uri }} style={styles.picture} resizeMode="cover" accessibilityLabel="Your new photo" />
      ) : (
        <View aria-hidden style={styles.picture}>
          <NoPhoto />
        </View>
      )}
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      <Button variant="secondary" icon="camera" label={photo ? 'Retake selfie' : 'Take selfie'} disabled={disabled} onPress={() => void selfie.take()} />
      <Button variant="quiet" label="Choose from library" disabled={disabled} onPress={() => void selfie.choose()} />
      {photo ? <Button variant="quiet" label="Remove photo" disabled={disabled} onPress={selfie.clear} /> : null}
      {problem ? <Notice tone="error">{problem}</Notice> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.sm },
  picture: { ...photoSize.card, borderRadius: radius.photo, alignSelf: 'center', overflow: 'hidden' },
  hint: { ...type.small, color: color.muted, textAlign: 'center', marginBottom: space.xs },
});
