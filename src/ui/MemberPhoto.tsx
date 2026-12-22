import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Icon } from './Icon';
import { initials } from './initials';
import { color, radius, space, type } from './theme';
import { forgetPhoto, usePhotoUrl } from './usePhotoUrl';

export type SettledPhoto = 'none' | 'loaded' | 'failed';
type Phase = SettledPhoto | 'loading';

/**
 * Large approved photo for the door check. Three different looks when there is no picture to compare:
 *   loading  plain tile, "Loading photo…"
 *   none     initials and "No photo": this person has no approved photo
 *   failed   warning icon and "Photo didn't load": they have one, but it could not be fetched
 * `onSettled` says once per photo how it ended (straight away when there is no photo), so the door screen can
 * start its hold then.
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
  onSettled?: (how: SettledPhoto) => void;
}) {
  const found = usePhotoUrl(photoPath);
  // Keyed by address so a new photo starts over at "loading".
  const [image, setImage] = useState<{ url: string; phase: 'loaded' | 'failed' } | null>(null);
  const phase: Phase = found.phase === 'ready' ? (image?.url === found.url ? image.phase : 'loading') : found.phase;
  const { url } = found;

  const settledFor = useRef<string | null | undefined>(undefined);
  const latestOnSettled = useRef(onSettled);
  useEffect(() => {
    latestOnSettled.current = onSettled;
  });
  useEffect(() => {
    if (phase === 'loading' || settledFor.current === photoPath) return;
    settledFor.current = photoPath;
    latestOnSettled.current?.(phase);
  }, [phase, photoPath]);

  const box = { width: size, height: size, borderRadius: radius.lg };
  return (
    <View style={[box, styles.frame, phase === 'failed' && styles.failed]}>
      {url && phase !== 'failed' ? (
        <Image
          accessibilityLabel={`Photo of ${name}`}
          source={{ uri: url }}
          style={[box, phase === 'loading' ? styles.hidden : null]}
          resizeMode="cover"
          onLoad={() => setImage({ url, phase: 'loaded' })}
          onError={() => {
            if (photoPath) forgetPhoto(photoPath);
            setImage({ url, phase: 'failed' });
          }}
        />
      ) : null}
      {phase !== 'loaded' ? (
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          {phase === 'none' ? (
            <Text aria-hidden style={styles.initials}>
              {initials(name)}
            </Text>
          ) : null}
          {phase === 'failed' ? <Icon name="warning" size={40} tint={color.warning} /> : null}
          <Text style={[styles.text, phase === 'failed' && styles.failedText]}>
            {phase === 'loading' ? 'Loading photo…' : phase === 'none' ? 'No photo' : "Photo didn't load"}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { backgroundColor: color.photoTint, overflow: 'hidden' },
  failed: { backgroundColor: color.warningBg },
  center: { alignItems: 'center', justifyContent: 'center', gap: space.sm },
  hidden: { opacity: 0 },
  initials: { ...type.display, color: color.forest },
  text: { ...type.lead, color: color.ink },
  failedText: { color: color.warning },
});
