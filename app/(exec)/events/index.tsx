import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSession } from '@/auth/useSession';
import { createEvent, useEvents } from '@/data/events';
import { torontoDate } from '@/domain/torontoTime';
import { Button, Field } from '@/ui/form';
import { EmptyNote, ListRow, Notice, Page, ScreenHeader, useWide } from '@/ui/kit';
import { color, space } from '@/ui/theme';
import { goBack } from '@/ui/goBack';

export default function Events() {
  const router = useRouter();
  const wide = useWide();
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

  const form = (
    <View style={[styles.form, wide && styles.formWide]}>
      <Field label="Event name" value={name} onChangeText={setName} placeholder="Event name" />
      <Field label="Date" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" accessibilityLabel="Event date (YYYY-MM-DD)" autoCapitalize="none" autoCorrect={false} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button label="Create event" disabled={saving} onPress={create} />
    </View>
  );
  const list = (
    <View style={styles.list}>
      <FlatList
        data={events}
        keyExtractor={(e) => e.id}
        ListEmptyComponent={
          <EmptyNote>
            {loadError ? 'Could not load events. Check your connection.' : loaded ? 'No events yet.' : 'Loading events…'}
          </EmptyNote>
        }
        renderItem={({ item }) => <ListRow title={item.name} meta={item.date} onPress={() => router.push(`/events/${item.id}` as Href)} />}
      />
    </View>
  );
  return (
    <Page max={wide ? 1040 : 640} gap={space.md}>
      <ScreenHeader title="Events" back={{ label: 'Back to members', onPress: () => goBack(router) }} />
      {wide ? (
        <View style={styles.cols}>
          {form}
          {list}
        </View>
      ) : (
        <>
          {form}
          {list}
        </>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  form: { gap: space.md },
  formWide: { width: 300 },
  cols: { flex: 1, flexDirection: 'row', gap: 56, alignItems: 'flex-start' },
  list: { flex: 1, width: '100%', borderTopWidth: 2, borderTopColor: color.ink },
});
