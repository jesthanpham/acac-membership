import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { listPhotosWaiting, searchMembers, type MemberRow } from '@/data/memberships';
import { Button, Field } from '@/ui/form';

export default function Members() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [rows, setRows] = useState<MemberRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = waiting ? await listPhotosWaiting() : await searchMembers(q);
        if (!cancelled) {
          setRows(res);
          setError(null);
        }
      } catch {
        if (!cancelled) setError('Could not load members. Check your connection.');
      }
    };
    if (waiting) {
      run();
      return () => {
        cancelled = true;
      };
    }
    const t = setTimeout(run, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, waiting]);

  return (
    <View style={styles.screen}>
      <Text style={styles.heading} accessibilityRole="header">Members</Text>
      <Button label="Scan QR" onPress={() => router.push('/scan-member' as Href)} />
      <Button label="Events" secondary onPress={() => router.push('/events' as Href)} />
      <Button label="Partners" secondary onPress={() => router.push('/manage-partners' as Href)} />
      <Button label="Import list" secondary onPress={() => router.push('/import' as Href)} />
      <Field
        value={q}
        onChangeText={(t) => {
          setWaiting(false);
          setQ(t);
        }}
        placeholder="Search name or email"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Button label="Photos waiting" secondary={!waiting} onPress={() => setWaiting((w) => !w)} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <FlatList
        data={rows}
        keyExtractor={(r) => r.uid}
        ListEmptyComponent={<Text style={styles.empty}>{waiting ? 'No photos waiting.' : q.trim() ? 'No matches.' : ''}</Text>}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" style={styles.row} onPress={() => router.push(`/members/${item.uid}` as Href)}>
            <Text style={styles.name}>{item.name}</Text>
            <Text style={styles.email}>{item.email}{item.pendingPhotoPath ? ' · Photo pending' : ''}</Text>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12, maxWidth: 520, width: '100%', alignSelf: 'center' },
  heading: { fontSize: 28, fontWeight: '700' },
  error: { color: '#b00020', fontSize: 15 },
  empty: { color: '#666', fontSize: 16, paddingVertical: 12 },
  row: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#bbb' },
  name: { fontSize: 18, fontWeight: '600' },
  email: { fontSize: 14, color: '#555' },
});
