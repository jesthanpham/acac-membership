import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { savePartner, setPartnerHidden, usePartnersState, type PartnerRow } from '@/data/partners';
import { Button, Field } from '@/ui/form';

type Draft = { id?: string; name: string; discount: string; category: string; address: string; url: string; sortOrder: string };
const EMPTY: Draft = { name: '', discount: '', category: '', address: '', url: '', sortOrder: '0' };

export default function ExecPartners() {
  const { partners } = usePartnersState(true);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof Draft) => (v: string) => setDraft((d) => ({ ...d, [k]: v }));

  const edit = (p: PartnerRow) => {
    setError(null);
    setDraft({
      id: p.id, name: p.name, discount: p.discount, category: p.category,
      address: p.address ?? '', url: p.url ?? '', sortOrder: String(p.sortOrder),
    });
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const n = Number(draft.sortOrder);
      await savePartner({
        id: draft.id, name: draft.name, discount: draft.discount, category: draft.category,
        address: draft.address, url: draft.url, sortOrder: Number.isFinite(n) ? n : 0,
      });
      setDraft(EMPTY);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the partner.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={styles.heading} accessibilityRole="header">Partners</Text>
      <Text style={styles.sub}>{draft.id ? 'Edit partner' : 'Add partner'}</Text>
      <Field value={draft.name} onChangeText={set('name')} placeholder="Name" />
      <Field value={draft.discount} onChangeText={set('discount')} placeholder="Discount" />
      <Field value={draft.category} onChangeText={set('category')} placeholder="Category" />
      <Field value={draft.address} onChangeText={set('address')} placeholder="Address (optional)" />
      <Field value={draft.url} onChangeText={set('url')} placeholder="Website (optional)" autoCapitalize="none" autoCorrect={false} />
      <Field value={draft.sortOrder} onChangeText={set('sortOrder')} placeholder="Sort order" keyboardType="numeric" />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button label="Save" disabled={saving} onPress={save} />
      {draft.id ? <Button secondary label="Cancel" onPress={() => { setDraft(EMPTY); setError(null); }} /> : null}
      <Text style={styles.sub}>All partners</Text>
      {partners.length === 0 ? <Text style={styles.empty}>No partners yet.</Text> : null}
      {partners.map((p) => (
        <View key={p.id} style={styles.row}>
          <Text style={styles.info} onPress={() => edit(p)} accessibilityRole="button">{p.name}</Text>
          <Text style={styles.meta}>{p.category} · {p.discount}</Text>
          {p.hidden ? <Text style={styles.hidden}>Hidden</Text> : null}
          <Button
            secondary
            label={`${p.hidden ? 'Show' : 'Hide'} ${p.name}`}
            onPress={() => void setPartnerHidden(p.id, !p.hidden).catch(() => setError('Could not update the partner.'))}
          />
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 16, gap: 10, maxWidth: 520, width: '100%', alignSelf: 'center' },
  heading: { fontSize: 28, fontWeight: '700' },
  sub: { fontSize: 18, fontWeight: '700', marginTop: 12 },
  error: { color: '#b00020', fontSize: 15 },
  empty: { color: '#666', fontSize: 16 },
  row: { gap: 4, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#bbb' },
  info: { fontSize: 18, fontWeight: '600' },
  meta: { fontSize: 14, color: '#555' },
  hidden: { fontSize: 13, fontWeight: '700', color: '#b00020' },
});
