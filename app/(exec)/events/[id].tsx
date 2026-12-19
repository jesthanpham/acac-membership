import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useAttendance } from '@/data/events';
import { torontoTime } from '@/domain/torontoTime';
import { Button } from '@/ui/form';
import { goBack } from '@/ui/goBack';
import { EmptyNote, ListRow, Page, ScreenHeader, useWide } from '@/ui/kit';
import { color, font, space, type } from '@/ui/theme';

export default function EventDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const wide = useWide();
  const { event, members, nonMemberCount } = useAttendance(id);
  const counts = (
    <View style={[styles.counts, wide && styles.countsWide]}>
      <Text style={styles.count}>Members: {members.length}</Text>
      <Text style={styles.count}>Non-members: {nonMemberCount}</Text>
      <Text style={[styles.count, styles.total]}>Total: {members.length + nonMemberCount}</Text>
    </View>
  );
  const list = (
    <View style={styles.list}>
      <FlatList
        data={members}
        keyExtractor={(m) => m.uid}
        ListEmptyComponent={<EmptyNote>No members checked in yet.</EmptyNote>}
        renderItem={({ item }) => (
          <ListRow title={item.name} trailing={<Text style={styles.time}>{item.scannedAt ? torontoTime(item.scannedAt.toDate()) : ''}</Text>} />
        )}
      />
    </View>
  );
  return (
    <Page max={wide ? 1040 : 640} gap={space.md}>
      <ScreenHeader
        title={event?.name ?? 'Event'}
        sub={event?.date ?? ''}
        back={{ label: 'Back to events', onPress: () => goBack(router, '/events' as Href) }}
      />
      {wide ? (
        <View style={styles.cols}>
          <View style={styles.side}>
            {counts}
            <Button label="Start scanning" onPress={() => router.push(`/events/${id}/scan` as Href)} />
          </View>
          {list}
        </View>
      ) : (
        <>
          {counts}
          <Button label="Start scanning" onPress={() => router.push(`/events/${id}/scan` as Href)} />
          {list}
        </>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  counts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.xl, rowGap: space.xs },
  countsWide: { flexDirection: 'column' },
  count: { ...type.lead, color: color.muted, fontVariant: ['tabular-nums'] },
  total: { fontFamily: font.bold, color: color.ink },
  cols: { flex: 1, flexDirection: 'row', gap: 56, alignItems: 'flex-start' },
  side: { width: 300, gap: space.lg },
  list: { flex: 1, width: '100%', borderTopWidth: 2, borderTopColor: color.ink },
  time: { ...type.bodyStrong, color: color.ink, fontVariant: ['tabular-nums'] },
});
