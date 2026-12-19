import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { photoDownloadUrl } from '@/data/photos';
import { color, radius, type } from './theme';

type Phase = 'loading' | 'loaded' | 'failed';

/**
 * Large approved photo for the door check. Says "Loading photo…" until the image is on screen, and
 * "No photo" only when there is none or it could not load. `onSettled` fires once per photo when it has
 * loaded or failed (straight away when there is no photo), so the door screen can start its hold then.
 */
export function MemberPhoto({
  name,
  photoPath,
  size = 240,
  onSettled,
}: {
  name: string;
  photoPath: string | null;
  size?: number;
  onSettled?: () => void;
}) {
  // Keyed by path so a new photo starts over at "loading".
  const [state, setState] = useState<{ path: string; url: string | null; phase: Phase } | null>(null);
  const current = photoPath && state?.path === photoPath ? state : null;
  const phase: Phase = !photoPath ? 'failed' : (current?.phase ?? 'loading');
  const url = current?.url ?? null;

  useEffect(() => {
    if (!photoPath) return;
    let cancelled = false;
    photoDownloadUrl(photoPath).then(
      (u) => !cancelled && setState({ path: photoPath, url: u, phase: 'loading' }),
      () => !cancelled && setState({ path: photoPath, url: null, phase: 'failed' }),
    );
    return () => {
      cancelled = true;
    };
  }, [photoPath]);

  const settledFor = useRef<string | null | undefined>(undefined);
  const latestOnSettled = useRef(onSettled);
  useEffect(() => {
    latestOnSettled.current = onSettled;
  });
  useEffect(() => {
    if (phase === 'loading' || settledFor.current === photoPath) return;
    settledFor.current = photoPath;
    latestOnSettled.current?.();
  }, [phase, photoPath]);

  const settle = (p: Phase) => {
    if (photoPath) setState((s) => (s && s.path === photoPath ? { ...s, phase: p } : s));
  };

  const box = { width: size, height: size, borderRadius: radius.lg };
  return (
    <View style={[box, styles.frame]}>
      {url && phase !== 'failed' ? (
        <Image
          accessibilityLabel={`Photo of ${name}`}
          source={{ uri: url }}
          style={[box, phase === 'loading' ? styles.hidden : null]}
          resizeMode="cover"
          onLoad={() => settle('loaded')}
          onError={() => settle('failed')}
        />
      ) : null}
      {phase !== 'loaded' ? (
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          <Text style={styles.emptyText}>{phase === 'loading' ? 'Loading photo…' : 'No photo'}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { backgroundColor: color.photoGhost, overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center' },
  hidden: { opacity: 0 },
  emptyText: { ...type.lead, color: color.ink },
});
