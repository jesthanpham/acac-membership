import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Icon } from './Icon';
import { NoPhoto } from './NoPhoto';
import { color, photo, radius, space, thick, type } from './theme';
import { forgetPhoto, usePhotoUrl } from './usePhotoUrl';

export type SettledPhoto = 'none' | 'loaded' | 'failed';
type Phase = SettledPhoto | 'loading';

/**
 * Large approved photo for the door check, in a white frame. It shrinks when the screen is short.
 * Three different looks when there is no picture to compare:
 *   loading  plain tile, "Loading photo…"
 *   none     the grey head and shoulders and "No photo": this person has no approved photo
 *   failed   warning icon and "Photo didn't load": they have one, but it could not be fetched
 * `onSettled` says once per photo how it ended (straight away when there is no photo), so the door screen can
 * start its hold then.
 */
export function MemberPhoto({
  name,
  photoPath,
  onSettled,
  style,
}: {
  name: string;
  photoPath: string | null;
  onSettled?: (how: SettledPhoto) => void;
  style?: StyleProp<ViewStyle>;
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

  return (
    // Usually inside the announced answer: without its own live setting, the photo arriving would read it all out again.
    <View aria-live="off" style={[styles.frame, phase === 'failed' && styles.failed, style]}>
      {url && phase !== 'failed' ? (
        <Image
          accessibilityLabel={`Photo of ${name}`}
          source={{ uri: url }}
          style={[StyleSheet.absoluteFill, styles.image, phase === 'loading' && styles.hidden]}
          resizeMode="cover"
          onLoad={() => setImage({ url, phase: 'loaded' })}
          onError={() => {
            if (photoPath) forgetPhoto(photoPath);
            setImage({ url, phase: 'failed' });
          }}
        />
      ) : null}
      {phase === 'none' ? <NoPhoto caption="No photo" /> : null}
      {phase === 'loading' || phase === 'failed' ? (
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          {phase === 'failed' ? <Icon name="warning" size={40} tint={color.warning} /> : null}
          <Text style={[styles.text, phase === 'failed' && styles.failedText]}>{phase === 'loading' ? 'Loading photo…' : "Photo didn't load"}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { height: photo.doorHeight, aspectRatio: photo.ratio, flexShrink: 1, minHeight: photo.doorMinHeight, borderRadius: radius.photo, borderWidth: thick, borderColor: color.white, backgroundColor: color.photo, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  failed: { backgroundColor: color.warningBg },
  center: { alignItems: 'center', justifyContent: 'center', gap: space.sm },
  hidden: { opacity: 0 },
  text: { ...type.lead, color: color.ink, textAlign: 'center' },
  failedText: { color: color.warning },
});
