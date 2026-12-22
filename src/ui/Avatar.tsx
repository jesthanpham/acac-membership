import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { NoPhoto } from './NoPhoto';
import { color, photo, radius } from './theme';
import { usePhotoUrl } from './usePhotoUrl';

/**
 * A small ID photo for a row, or the grey head and shoulders until it loads, if it fails, or if there is none.
 * Decorative: the name is always written next to it, so screen readers skip it.
 * - `photoPath`: storage path of the approved photo
 */
export function Avatar({ photoPath }: { photoPath: string | null }) {
  const { url } = usePhotoUrl(photoPath);
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <View aria-hidden style={styles.frame}>
      {url && url !== broken ? <Image source={{ uri: url }} style={styles.image} resizeMode="cover" onError={() => setBroken(url)} /> : <NoPhoto />}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { ...photo.row, borderRadius: radius.photo, overflow: 'hidden', flexShrink: 0, backgroundColor: color.photo },
  image: { ...photo.row },
});
