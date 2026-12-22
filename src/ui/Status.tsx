import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ease, type PressState } from './form';
import { Icon, type IconName } from './Icon';
import { color, hairline, radius, space, touch, type } from './theme';

export type BadgeStatus = 'active' | 'unpaid' | 'expired' | 'photo' | 'exec' | 'owner';

const BADGES: Record<BadgeStatus, { label: string; icon: IconName | null; bg: string; fg: string }> = {
  active: { label: 'Active', icon: 'check', bg: color.successBg, fg: color.successText },
  unpaid: { label: 'Not paid yet', icon: 'clock', bg: color.warningBg, fg: color.warning },
  expired: { label: 'Expired', icon: 'ban', bg: color.sunken, fg: color.neutral },
  photo: { label: 'Photo waiting', icon: 'camera', bg: color.warningBg, fg: color.warning },
  exec: { label: 'Exec', icon: null, bg: color.forest, fg: color.onDark },
  owner: { label: 'Owner', icon: null, bg: color.forest, fg: color.onDark },
};

/** The word on a badge, for the label of a row that has one. */
export const badgeLabel = (status: BadgeStatus) => BADGES[status].label;

/**
 * A small icon-and-word tag for a member's state.
 * - `status`: "active", "unpaid", "expired", "photo" (waiting for approval), "exec" or "owner"
 * - `label`: replaces the default word
 */
export function StatusBadge({ status, label }: { status: BadgeStatus; label?: string }) {
  const b = BADGES[status];
  return (
    <View style={[styles.badge, { backgroundColor: b.bg }]}>
      {b.icon ? <Icon name={b.icon} size={14} tint={b.fg} weight={2.5} /> : null}
      <Text style={[styles.badgeText, { color: b.fg }]}>{label ?? b.label}</Text>
    </View>
  );
}

/**
 * A filter that is on or off. Announced as a checkbox.
 * - `label`, `selected`, `onPress`
 * - `count`: a number after the label, e.g. photos waiting
 */
export function Chip({ label, selected, onPress, count }: { label: string; selected: boolean; onPress: () => void; count?: number }) {
  const tint = selected ? color.onDark : color.ink;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={count === undefined ? label : `${label}, ${count}`}
      aria-checked={selected}
      onPress={onPress}
      style={({ pressed, hovered }: PressState) => [styles.chip, ease, (hovered || pressed) && styles.chipHover, selected && styles.chipOn]}
    >
      {selected ? <Icon name="check" size={16} tint={tint} weight={2.5} /> : null}
      <Text style={[styles.chipText, { color: tint }]}>{label}</Text>
      {count === undefined ? null : <Text style={[styles.chipCount, { color: selected ? color.mintText : color.muted }]}>{count}</Text>}
    </Pressable>
  );
}

/**
 * One number with its name. Put two or three in a row with `flexDirection: 'row'`; each takes an equal share.
 * - `label`, `value`
 * - `hint`: a quiet second line
 */
export function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value}${hint ? `, ${hint}` : ''}`} style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      {hint ? <Text style={styles.statHint}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start', borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: space.xxs },
  badgeText: { ...type.smallStrong },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    alignSelf: 'flex-start',
    minHeight: touch,
    borderRadius: radius.full,
    borderWidth: hairline,
    borderColor: color.lineStrong,
    backgroundColor: color.surface,
    paddingHorizontal: space.md,
  },
  chipHover: { backgroundColor: color.hover },
  chipOn: { backgroundColor: color.forest, borderColor: color.forest },
  chipText: { ...type.smallStrong },
  chipCount: { ...type.small, fontVariant: ['tabular-nums'] },
  stat: { flex: 1, backgroundColor: color.surface, borderWidth: hairline, borderColor: color.line, borderRadius: radius.md, padding: space.md },
  statLabel: { ...type.small, color: color.muted },
  statValue: { ...type.title, color: color.ink, fontVariant: ['tabular-nums'] },
  statHint: { ...type.small, color: color.muted },
});
