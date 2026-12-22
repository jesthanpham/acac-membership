import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import type { PressState } from './form';
import { Icon, type IconName } from './Icon';
import { color, hairline, radius, space, thick, touch, type } from './theme';

export type BadgeStatus = 'active' | 'unpaid' | 'expired' | 'photo' | 'exec' | 'owner';

const BADGES: Record<BadgeStatus, { label: string; icon: IconName | null; tint: string }> = {
  active: { label: 'Active', icon: 'check-circle', tint: color.success },
  unpaid: { label: 'Not paid yet', icon: 'alert-circle', tint: color.warning },
  expired: { label: 'Expired', icon: 'ban', tint: color.neutral },
  photo: { label: 'Photo waiting', icon: 'portrait', tint: color.ink },
  exec: { label: 'Exec', icon: null, tint: color.muted },
  owner: { label: 'Owner', icon: null, tint: color.muted },
};

/** The word on a badge, for the label of a row that has one. */
export const badgeLabel = (status: BadgeStatus) => BADGES[status].label;

/**
 * A member's state as an icon and a word, with no box around it.
 * - `status`: "active", "unpaid", "expired", "photo" (waiting for approval), "exec" or "owner"
 * - `label`: replaces the default word
 */
export function StatusBadge({ status, label }: { status: BadgeStatus; label?: string }) {
  const b = BADGES[status];
  return (
    <View style={styles.badge}>
      {b.icon ? <Icon name={b.icon} size={17} tint={b.tint} /> : null}
      <Text style={[styles.badgeText, { color: b.tint }]}>{label ?? b.label}</Text>
    </View>
  );
}

/**
 * A choice in a row of underlined text tabs: a filter, or one of a few years. Announced as a checkbox.
 * - `label`, `selected`, `onPress`
 * - `count`: a number after the label, e.g. photos waiting
 */
export function TextTab({ label, selected, onPress, count }: { label: string; selected: boolean; onPress: () => void; count?: number }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={count === undefined ? label : `${label}, ${count}`}
      aria-checked={selected}
      onPress={onPress}
      style={styles.tab}
    >
      {({ pressed, hovered }: PressState) => (
        <View style={[styles.tabWords, selected && styles.tabWordsOn]}>
          <Text style={[styles.tabText, (selected || pressed || hovered) && styles.tabTextOn, selected && styles.tabTextSelected]}>{count === undefined ? label : `${label} ${count}`}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** The row `TextTab`s sit in, with a hairline under it. */
export function TextTabs({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.tabs, style]}>{children}</View>;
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
  badge: { flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start' },
  badgeText: { ...type.status },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.xl, borderBottomWidth: hairline, borderBottomColor: color.line },
  tab: { minHeight: touch, minWidth: touch },
  // The line is on the words, not the tap area, so it is exactly as wide as they are.
  tabWords: { flexGrow: 1, alignSelf: 'flex-start', justifyContent: 'center', paddingTop: thick, borderBottomWidth: thick, borderBottomColor: 'transparent' },
  tabWordsOn: { borderBottomColor: color.brand },
  tabText: { ...type.tab, color: color.muted },
  tabTextOn: { color: color.ink },
  tabTextSelected: { ...type.tabStrong },
  stat: { flex: 1, backgroundColor: color.surface, borderWidth: hairline, borderColor: color.line, borderRadius: radius.md, padding: space.md },
  statLabel: { ...type.small, color: color.muted },
  statValue: { ...type.title, color: color.ink, fontVariant: ['tabular-nums'] },
  statHint: { ...type.small, color: color.muted },
});
