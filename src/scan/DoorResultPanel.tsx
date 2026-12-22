import { useEffect, useRef, type ComponentRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Button } from '@/ui/form';
import { Icon } from '@/ui/Icon';
import { MemberPhoto, type SettledPhoto } from '@/ui/MemberPhoto';
import { color, space, type } from '@/ui/theme';
import { LOOKS, type DoorMessage } from './doorResult';

/**
 * The answer for one card, over the whole screen. Tapping anywhere dismisses it, and so do Enter and Escape.
 * - `onPhotoSettled`: how loading their photo ended, straight away when they have none
 * - `eventName`, `counts`: the lines at the top and bottom
 * - `action`: one extra button for this answer
 */
export function DoorResultPanel({
  message,
  eventName,
  counts,
  onDismiss,
  onPhotoSettled,
  action,
}: {
  message: DoorMessage;
  eventName?: string;
  counts: string;
  onDismiss: () => void;
  onPhotoSettled?: (how: SettledPhoto) => void;
  action?: { label: string; onPress: () => void; busy?: boolean };
}) {
  const nextButton = useRef<ComponentRef<typeof Pressable>>(null);
  const latestDismiss = useRef(onDismiss);
  useEffect(() => {
    latestDismiss.current = onDismiss;
  });
  useEffect(() => {
    nextButton.current?.focus();
    if (typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') latestDismiss.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const short = useWindowDimensions().height < SHORT_SCREEN;
  const scale = short ? 0.7 : 1;
  const { icon, bg, text } = LOOKS[message.look];
  const { person, words, checkedInAt } = message;
  const tint = { color: text };
  return (
    <View style={[StyleSheet.absoluteFill, styles.panel, safeTop, { backgroundColor: bg }]}>
      {eventName ? (
        <Text numberOfLines={1} style={[styles.event, tint]}>
          {eventName}
        </Text>
      ) : null}
      <View style={[styles.icon, short && styles.iconShort]}>
        <Icon name={icon} size={(icon === 'check' ? CHECK : OTHER) * scale} tint={text} weight={icon === 'check' ? 3 : 2} />
      </View>
      <View accessibilityRole="alert" style={styles.answer}>
        <Text style={[words.length > ONE_LINE ? styles.outcomeLong : styles.outcome, tint]}>{words.replace(/ (?=[ap]m$)/, '\u00a0')}</Text>
        {person ? (
          <>
            <MemberPhoto name={person.name} photoPath={person.photoPath} onSettled={onPhotoSettled} style={styles.photo} />
            <Text numberOfLines={2} style={[styles.name, tint]}>
              {person.name}
            </Text>
          </>
        ) : null}
        {checkedInAt ? <Text style={[styles.time, tint]}>Checked in {checkedInAt}</Text> : null}
      </View>
      <Text aria-hidden style={[styles.hint, tint]}>
        Tap to scan next
      </Text>
      {/* On top of the words, not around them: a button's label would replace them for a screen reader. */}
      <Pressable ref={nextButton} accessibilityRole="button" accessibilityLabel="Scan next" onPress={onDismiss} style={StyleSheet.absoluteFill} />
      {action ? <Button label={action.label} variant="secondary" busy={action.busy} onPress={action.onPress} style={styles.action} /> : null}
      <Text style={[styles.counts, tint]}>{counts}</Text>
    </View>
  );
}

/** The bare check is drawn larger: it only fills the middle of its square, and the others fill all of theirs. */
const CHECK = 120;
const OTHER = 76;
/** Longer answers than this take a sentence, and smaller letters. */
const ONE_LINE = 14;
/** A small phone, or one whose browser bars take their share: a smaller icon leaves room for the photo. */
const SHORT_SCREEN = 640;
const safeTop = Platform.OS === 'web' ? ({ paddingTop: 'calc(16px + env(safe-area-inset-top))' } as object) : null;

const styles = StyleSheet.create({
  panel: { alignItems: 'center', padding: space.lg, backgroundColor: color.neutral },
  event: { flexShrink: 0, ...type.bodyStrong, textAlign: 'center' },
  icon: { height: OTHER, marginTop: space.xl, marginBottom: space.md, justifyContent: 'center' },
  iconShort: { height: OTHER * 0.7, marginTop: space.md, marginBottom: space.sm },
  // Shrinks on a short screen, and the photo in it is what gives way.
  answer: { flexShrink: 1, alignItems: 'center', maxWidth: 560 },
  outcome: { ...type.doorWord, textAlign: 'center' },
  outcomeLong: { ...type.doorLong, textAlign: 'center' },
  photo: { marginTop: space.lg, marginBottom: space.md },
  name: { flexShrink: 0, ...type.doorName, textAlign: 'center' },
  time: { ...type.door, textAlign: 'center' },
  hint: { ...type.doorStrong, textAlign: 'center', marginTop: 'auto', paddingTop: space.md },
  action: { alignSelf: 'center', minWidth: 220, marginTop: space.sm },
  counts: { ...type.body, textAlign: 'center', marginTop: space.xs, fontVariant: ['tabular-nums'] },
});
