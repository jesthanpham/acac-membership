import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useAttendance } from '@/data/events';
import { torontoTime } from '@/domain/torontoTime';
import { Button } from '@/ui/form';
import { goBack } from '@/ui/goBack';

export default function EventDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { event, members, nonMemberCount } = useAttendance(id);
  return (
    <View style={styles.screen}>
      <Text style={styles.heading} accessibilityRole="header">{event?.name ?? 'Event'}</Text>
      <Text style={styles.date}>{event?.date ?? ''}</Text>
      <View style={styles.counts}>
        <Text style={styles.count}>Members: {members.length}</Text>
        <Text style={styles.count}>Non-members: {nonMemberCount}</Text>
        <Text style={styles.count}>Total: {members.length + nonMemberCount}</Text>
      </View>
      <Button label="Start scanning" onPress={() => router.push(`/events/${id}/scan` as Href)} />
      <FlatList
        data={members}
        keyExtractor={(m) => m.uid}
        ListEmptyComponent={<Text style={styles.empty}>No members checked in yet.</Text>}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Text style={styles.name}>{item.name}</Text>
            <Text style={styles.time}>{item.scannedAt ? torontoTime(item.scannedAt.toDate()) : ''}</Text>
          </View>
        )}
      />
      <Button label="Back to events" secondary onPress={() => goBack(router, '/events' as Href)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12, maxWidth: 520, width: '100%', alignSelf: 'center' },
  heading: { fontSize: 28, fontWeight: '700' },
  date: { fontSize: 16, color: '#555' },
  counts: { gap: 4 },
  count: { fontSize: 18, fontWeight: '600' },
  empty: { color: '#666', fontSize: 16, paddingVertical: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#bbb' },
  name: { fontSize: 17 },
  time: { fontSize: 15, color: '#555' },
});
