import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { initials } from './initials';
import { color, font } from './theme';
import { usePhotoUrl } from './usePhotoUrl';

/**
 * A round photo, or the person's initials until it loads, if it fails, or if there is none. Decorative: the name
 * is always written next to it, so screen readers skip it.
 * - `name`: used for the initials
 * - `photoPath`: storage path of the approved photo
 * - `uri`: an address already in hand; wins over `photoPath`
 * - `size`: px, default 40
 */
export function Avatar({ name, photoPath, uri, size = 40 }: { name: string; photoPath?: string | null; uri?: string | null; size?: number }) {
  const found = usePhotoUrl(uri ? null : photoPath);
  const src = uri ?? found.url;
  const [broken, setBroken] = useState<string | null>(null);
  const box = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View aria-hidden style={[styles.frame, box]}>
      <Text style={[styles.initials, { fontSize: size >= 64 ? 22 : size >= 36 ? 16 : 14 }]}>{initials(name)}</Text>
      {src && src !== broken ? <Image source={{ uri: src }} style={[StyleSheet.absoluteFill, box]} resizeMode="cover" onError={() => setBroken(src)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { backgroundColor: color.photoTint, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 },
  initials: { fontFamily: font.semi, color: color.forest },
});
