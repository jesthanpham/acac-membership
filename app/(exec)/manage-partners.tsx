import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { savePartner, setPartnerHidden, usePartnersState, type PartnerRow } from '@/data/partners';
import { Button, Field } from '@/ui/form';
import { Flag, ListRow, Notice, EmptyNote, ScreenHeader, ScrollPage, SectionTitle, useWide } from '@/ui/kit';
import { space } from '@/ui/theme';
import { goBack } from '@/ui/goBack';
import { useRouter } from 'expo-router';

type Draft = { id?: string; name: string; discount: string; category: string; address: string; url: string; sortOrder: string };
const EMPTY: Draft = { name: '', discount: '', category: '', address: '', url: '', sortOrder: '0' };

export default function ExecPartners() {
  const router = useRouter();
  const wide = useWide();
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

  const form = (
    <View style={[styles.form, wide && styles.formWide]}>
      <SectionTitle>{draft.id ? 'Edit partner' : 'Add partner'}</SectionTitle>
      <Field value={draft.name} onChangeText={set('name')} placeholder="Name" />
      <Field value={draft.discount} onChangeText={set('discount')} placeholder="Discount" />
      <Field value={draft.category} onChangeText={set('category')} placeholder="Category" />
      <Field value={draft.address} onChangeText={set('address')} placeholder="Address (optional)" />
      <Field value={draft.url} onChangeText={set('url')} placeholder="Website (optional)" autoCapitalize="none" autoCorrect={false} />
      <Field value={draft.sortOrder} onChangeText={set('sortOrder')} placeholder="Sort order" keyboardType="numeric" />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button label="Save" disabled={saving} onPress={save} />
      {draft.id ? <Button secondary label="Cancel" onPress={() => { setDraft(EMPTY); setError(null); }} /> : null}
    </View>
  );
  const list = (
    <View style={styles.list}>
      <SectionTitle>All partners</SectionTitle>
      {partners.length === 0 ? <EmptyNote>No partners yet.</EmptyNote> : null}
      {partners.map((p) => (
        <ListRow
          key={p.id}
          title={p.name}
          meta={
            <>
              {p.category} · {p.discount}
              {p.hidden ? ' · ' : ''}
              {p.hidden ? <Flag>Hidden</Flag> : null}
            </>
          }
          onPress={() => edit(p)}
          trailing={
            <Button
              secondary
              compact
              label={`${p.hidden ? 'Show' : 'Hide'} ${p.name}`}
              onPress={() => void setPartnerHidden(p.id, !p.hidden).catch(() => setError('Could not update the partner.'))}
            />
          }
        />
      ))}
    </View>
  );
  return (
    <ScrollPage max={wide ? 1040 : 640} gap={space.md}>
      <ScreenHeader title="Partners" back={{ label: 'Back to members', onPress: () => goBack(router) }} />
      <View style={[styles.cols, wide && styles.colsWide]}>
        {form}
        {list}
      </View>
    </ScrollPage>
  );
}

const styles = StyleSheet.create({
  cols: { gap: space.lg },
  colsWide: { flexDirection: 'row', alignItems: 'flex-start', gap: 56 },
  form: { gap: space.md },
  formWide: { width: 340 },
  list: { flex: 1, width: '100%' },
});
