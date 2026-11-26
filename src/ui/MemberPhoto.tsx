import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { photoDownloadUrl } from '@/data/photos';

/** Large approved photo for the door check; a plain placeholder when there is none. */
export function MemberPhoto({ name, photoPath, size = 240 }: { name: string; photoPath: string | null; size?: number }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (photoPath) {
      photoDownloadUrl(photoPath).then(
        (u) => !cancelled && setUrl(u),
        () => undefined,
      );
    }
    return () => {
      cancelled = true;
    };
  }, [photoPath]);
  const box = { width: size, height: size, borderRadius: 12 };
  if (url) {
    return <Image accessibilityLabel={`Photo of ${name}`} source={{ uri: url }} style={box} resizeMode="cover" />;
  }
  return (
    <View style={[box, styles.empty]}>
      <Text style={styles.emptyText}>No photo</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { backgroundColor: 'rgba(255,255,255,0.5)', alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 18, color: '#333' },
});
