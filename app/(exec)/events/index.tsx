import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/useSession';
import { createEvent, useEvents } from '@/data/events';
import { torontoDate } from '@/domain/torontoTime';
import { Button, Field } from '@/ui/form';

export default function Events() {
  const router = useRouter();
  const { uid } = useSession();
  const { events, loaded, error: loadError } = useEvents();
  const [name, setName] = useState('');
  const [date, setDate] = useState(() => torontoDate());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const create = async () => {
    if (!name.trim()) return setError('Give the event a name.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError('Date must look like 2026-09-10.');
    setSaving(true);
    setError(null);
    try {
      const id = await createEvent(name, date, uid ?? '');
      setName('');
      router.push(`/events/${id}` as Href);
    } catch {
      setError('Could not create the event. Check your connection.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.screen}>
      <Text style={styles.heading} accessibilityRole="header">Events</Text>
      <Field value={name} onChangeText={setName} placeholder="Event name" />
      <Field value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" accessibilityLabel="Event date (YYYY-MM-DD)" autoCapitalize="none" autoCorrect={false} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button label="Create event" disabled={saving} onPress={create} />
      <FlatList
        data={events}
        keyExtractor={(e) => e.id}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {loadError ? 'Could not load events. Check your connection.' : loaded ? 'No events yet.' : 'Loading events…'}
          </Text>
        }
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" style={styles.row} onPress={() => router.push(`/events/${item.id}` as Href)}>
            <Text style={styles.name}>{item.name}</Text>
            <Text style={styles.date}>{item.date}</Text>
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
  date: { fontSize: 14, color: '#555' },
});
