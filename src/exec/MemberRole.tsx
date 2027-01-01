import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { setRole } from '@/data/memberships';
import { Button } from '@/ui/form';
import { ConfirmSheet } from '@/ui/kit';
import { color, hairline, space } from '@/ui/theme';
import type { SectionProps } from './useMember';

/** Make a member an exec, or take exec away. Owners only: shows nothing to anyone else. */
export function MemberRole({ uid, member, exec, busy, change, onNote }: SectionProps) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const removing = member.role === 'exec';
  if (!exec.owner || uid === exec.uid || member.role === 'owner') return null;
  const next = removing ? 'member' : 'exec';
  const label = removing ? 'Remove exec' : 'Make exec';

  const save = async () => {
    onNote(null);
    setError(null);
    const res = await change({
      key: 'role',
      write: () => setRole(uid, next),
      done: (now) => now.member?.role === next,
      failed: "Couldn't change their role.",
    });
    if (!res) return;
    if (!res.ok) return setError(res.text);
    setAsking(false);
    onNote({ tone: 'success', text: removing ? `${member.name} is no longer an exec.` : `${member.name} is an exec now.` });
  };

  return (
    <View style={styles.section}>
      <Button label={label} variant="quiet" compact disabled={busy !== null} onPress={() => { setError(null); setAsking(true); }} />
      <ConfirmSheet
        visible={asking}
        title={removing ? `Remove ${member.name} as an exec?` : `Make ${member.name} an exec?`}
        body={
          removing
            ? 'They lose the exec tabs right away and keep their own card.'
            : "They'll see every member and can take payments, approve photos and check people in. Only an owner can add or remove execs."
        }
        confirmLabel={label}
        destructive={removing}
        busy={busy === 'role'}
        error={error}
        onConfirm={() => void save()}
        onCancel={() => setAsking(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: space.xl, paddingTop: space.sm, borderTopWidth: hairline, borderTopColor: color.line },
});
