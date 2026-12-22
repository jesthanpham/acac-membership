import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Modal, Platform, StyleSheet, Text, View } from 'react-native';
import { listMembers, type MemberListRow } from '@/data/memberships';
import { filterMembers } from '@/domain/memberSearch';
import { membershipYear } from '@/domain/membershipYear';
import { serverDate } from '@/domain/serverClock';
import { withTimeout } from '@/domain/timeout';
import { Button, Field } from '@/ui/form';
import { EmptyNote, ListRow, Notice, SkeletonRows, StatusBadge } from '@/ui/kit';
import { badgeLabel } from '@/ui/Status';
import { color, space, type, width } from '@/ui/theme';
import { useReducedMotion } from '@/ui/useReducedMotion';

const LOAD_TIMEOUT_MS = 15_000;
const safeArea =
  Platform.OS === 'web'
    ? ({ paddingTop: 'calc(16px + env(safe-area-inset-top))', paddingBottom: 'env(safe-area-inset-bottom)' } as object)
    : null;

/** Find a member by name or email and pick them. Fills the screen, so a phone's keyboard can't cover the search. */
export function NameSheet({ visible, onPick, onClose }: { visible: boolean; onPick: (uid: string) => void; onClose: () => void }) {
  const reduced = useReducedMotion();
  const [rows, setRows] = useState<MemberListRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState(false);
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    // Cleared on opening, not on closing, so the full list doesn't flash back while the sheet goes away.
    if (visible) {
      setSearch('');
      setPicked(false);
    }
  }
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const next = await withTimeout(listMembers(membershipYear(serverDate())), LOAD_TIMEOUT_MS, () => new Error('timed out'));
      if (mounted.current) setRows(next);
    } catch (e) {
      console.warn('member list failed', e);
      if (mounted.current) setFailed(true);
    }
  }, []);

  // Read again on every opening, for people who joined at the door; the last list shows meanwhile.
  useEffect(() => {
    if (visible) void Promise.resolve().then(load);
  }, [visible, load]);

  const pick = (uid: string) => {
    setPicked(true); // the answer must not show up behind a fading list
    onPick(uid);
  };

  return (
    <Modal {...({ 'aria-label': 'Check in by name' } as object)} visible={visible} animationType={reduced || picked ? 'none' : 'fade'} onRequestClose={onClose}>
      <View style={styles.ground}>
        <View style={[styles.sheet, safeArea]}>
          <View style={styles.top}>
            <Text accessibilityRole="header" style={styles.title}>
              Check in by name
            </Text>
            <Button label="Cancel" variant="quiet" compact onPress={onClose} />
          </View>
          <Field label="Name or email" icon="search" value={search} onChangeText={setSearch} autoFocus autoCorrect={false} autoCapitalize="none" />
          {failed ? (
            <View style={styles.failed}>
              <Notice tone="error">{"Couldn't load the member list. Check your connection."}</Notice>
              <Button label="Try again" variant="secondary" onPress={() => void load()} />
            </View>
          ) : null}
          {rows ? (
            <FlatList
              data={filterMembers(rows, search)}
              keyExtractor={(m) => m.uid}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={<EmptyNote>Nobody by that name has an account.</EmptyNote>}
              renderItem={({ item }) => {
                const status = item.paid ? 'active' : 'unpaid';
                return (
                  <ListRow
                    title={item.name}
                    meta={item.email}
                    accessibilityLabel={`Check in ${item.name}, ${item.email}, ${badgeLabel(status)}`}
                    status={<StatusBadge status={status} />}
                    onPress={() => pick(item.uid)}
                  />
                );
              }}
            />
          ) : failed ? null : (
            <SkeletonRows label="Loading members" avatar={false} />
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  ground: { flex: 1, backgroundColor: color.paper },
  sheet: { flex: 1, width: '100%', maxWidth: width.list, alignSelf: 'center', paddingHorizontal: space.lg, paddingTop: space.lg, gap: space.md },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  title: { ...type.heading, color: color.ink, flex: 1 },
  failed: { gap: space.sm },
});
