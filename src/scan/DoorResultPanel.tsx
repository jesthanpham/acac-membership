import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Button } from '@/ui/form';
import { Icon } from '@/ui/Icon';
import { MemberPhoto } from '@/ui/MemberPhoto';
import { color, space, type } from '@/ui/theme';
import { LOOKS, type DoorMessage } from './doorResult';

/**
 * The answer for one card, over the whole screen. Tapping anywhere dismisses it.
 * - `action`: one extra button for this answer
 */
export function DoorResultPanel({ message, onDismiss, action }: { message: DoorMessage; onDismiss: () => void; action?: { label: string; onPress: () => void; busy?: boolean } }) {
  const { width, height } = useWindowDimensions();
  const { icon, bg, text } = LOOKS[message.look];
  const { person, words } = message;
  const tint = { color: text };
  return (
    <View style={[StyleSheet.absoluteFill, styles.panel, { backgroundColor: bg }]}>
      <Icon name={icon} size={72} tint={text} weight={2.5} />
      {person?.photoPath ? (
        <MemberPhoto name={person.name} photoPath={person.photoPath} size={Math.round(Math.min(340, height * 0.36, width - space.lg * 2))} />
      ) : null}
      <View accessibilityRole="alert" style={styles.words}>
        <Text style={[styles.outcome, tint]}>{words}</Text>
        {person ? (
          <Text numberOfLines={2} style={[styles.name, tint]}>
            {person.name}
          </Text>
        ) : null}
      </View>
      <Text aria-hidden style={[styles.hint, tint]}>
        Tap to scan next
      </Text>
      {/* On top of the words, not around them: a button's label would replace them for a screen reader. */}
      <Pressable accessibilityRole="button" accessibilityLabel="Scan next" onPress={onDismiss} style={StyleSheet.absoluteFill} />
      {action ? <Button label={action.label} variant="secondary" busy={action.busy} onPress={action.onPress} style={styles.action} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.lg, backgroundColor: color.neutral },
  words: { alignItems: 'center', gap: space.xs, maxWidth: 560 },
  outcome: { ...type.scan, textAlign: 'center' },
  name: { ...type.title, textAlign: 'center' },
  hint: { ...type.lead, textAlign: 'center' },
  action: { alignSelf: 'center', minWidth: 220 },
});
