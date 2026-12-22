import { Image, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/ui/form';
import { Icon, Notice } from '@/ui/kit';
import { color, space, type } from '@/ui/theme';
import type { useSelfie } from '@/ui/useSelfie';

/**
 * The picked photo (or an empty avatar), with the camera and the library as two ways to get one.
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
        <View aria-hidden style={[styles.picture, styles.empty]}>
          <Icon name="camera" size={40} tint={color.brand} />
        </View>
      )}
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      <Button variant="secondary" icon="camera" label={photo ? 'Retake selfie' : 'Take selfie'} disabled={disabled} onPress={() => void selfie.take()} />
      <Button variant="quiet" label="Choose from library" disabled={disabled} onPress={() => void selfie.choose()} />
      {problem ? <Notice tone="error">{problem}</Notice> : null}
    </View>
  );
}

const SIZE = 128;
const styles = StyleSheet.create({
  field: { gap: space.sm },
  picture: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, alignSelf: 'center', backgroundColor: color.photoTint },
  empty: { alignItems: 'center', justifyContent: 'center' },
  hint: { ...type.small, color: color.muted, textAlign: 'center', marginBottom: space.xs },
});
