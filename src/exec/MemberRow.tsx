import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { MemberListRow } from '@/data/memberships';
import { Avatar } from '@/ui/Avatar';
import { ease, type PressState } from '@/ui/form';
import { StatusBadge } from '@/ui/kit';
import { badgeLabel } from '@/ui/Status';
import { color, hairline, space, type } from '@/ui/theme';

/**
 * One person in a list: photo, name and email, and what is still open about them in a column of its own on the right.
 * Give the list `memberList` as its style, so the lines run past the page's side padding.
 * - `brief`: no photo and nothing about a waiting one, for picking a name quickly
 * - `action`: what pressing it does, read before the name ("Check in"); without it, the row's own words are read
 */
export function MemberRow({ member, brief, action, onPress }: { member: MemberListRow; brief?: boolean; action?: string; onPress: () => void }) {
  const status = member.paid ? 'active' : 'unpaid';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={action ? `${action} ${member.name}, ${member.email}, ${badgeLabel(status)}` : undefined}
      onPress={onPress}
      style={({ pressed, hovered }: PressState) => [styles.row, brief && styles.short, ease, (pressed || hovered) && styles.active]}
    >
      {brief ? null : <Avatar photoPath={member.photoPath} />}
      <View style={styles.who}>
        <Text style={styles.name}>{member.name}</Text>
        <Text numberOfLines={1} style={styles.email}>
          {member.email}
        </Text>
      </View>
      <View style={styles.status}>
        <StatusBadge status={status} />
        {member.pendingPhotoPath && !brief ? <StatusBadge status="photo" /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.snug, minHeight: 80, paddingVertical: space.sm, paddingHorizontal: space.lg, borderBottomWidth: hairline, borderBottomColor: color.line },
  short: { minHeight: 64 },
  active: { backgroundColor: color.hover },
  who: { flex: 1 },
  name: { ...type.bodyStrong, color: color.ink },
  email: { ...type.small, color: color.muted },
  // One width for all, so the icons line up and the column can be read downwards.
  status: { width: 114, gap: space.xxs },
});

export const memberList = { marginHorizontal: -space.lg } as const;
