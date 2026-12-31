import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { normalizeUrl, savePartner, type PartnerRow } from '@/data/partners';
import { reportFailure } from '@/report/reportFailure';
import { Button, Field } from '@/ui/form';
import { Notice, SectionTitle } from '@/ui/kit';
import { space } from '@/ui/theme';
import { useInvalidFocus } from '@/ui/useInvalidFocus';
import { SaveTimeoutError } from '@/data/saving';
import { saveErrorText } from './saveError';
import { useSaving } from './useSaving';

type Draft = { name: string; discount: string; category: string; address: string; url: string; position: string };
/** The longest text the server takes. */
const MAX = { name: 200, discount: 500, category: 100, address: 300, url: 2000 } as const;

/** Top to bottom, as on screen. */
const FIELDS: readonly (keyof Draft)[] = ['name', 'discount', 'category', 'address', 'url', 'position'];

function problems(d: Draft): Partial<Record<keyof Draft, string>> {
  const out: Partial<Record<keyof Draft, string>> = {};
  if (!d.name.trim()) out.name = 'Enter the name.';
  if (!d.discount.trim()) out.discount = 'Enter the discount.';
  if (!d.category.trim()) out.category = 'Enter a category, like Food.';
  try {
    normalizeUrl(d.url);
  } catch {
    out.url = 'Enter a web address, like example.com.';
  }
  for (const k of Object.keys(MAX) as (keyof typeof MAX)[]) {
    if (d[k].trim().length > MAX[k]) out[k] = `Use ${MAX[k]} characters or fewer.`;
  }
  if (!/^\d{1,4}$/.test(d.position.trim())) out.position = 'Enter a whole number, like 1.';
  return out;
}

/**
 * Add a partner, or edit `partner`.
 * - `nextPosition`: where a new one goes
 * - `onDone`: called with the name once it is saved
 */
export function PartnerForm({ partner, nextPosition = 1, onDone, onCancel }: {
  partner?: PartnerRow;
  nextPosition?: number;
  onDone: (name: string) => void;
  onCancel?: () => void;
}) {
  // A null position has not been typed in: the last one is only known once the list has loaded.
  const [draft, setDraft] = useState<Omit<Draft, 'position'> & { position: string | null }>({
    name: partner?.name ?? '',
    discount: partner?.discount ?? '',
    category: partner?.category ?? '',
    address: partner?.address ?? '',
    url: partner?.url ?? '',
    position: partner ? String(partner.sortOrder) : null,
  });
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useSaving();
  const { field, focusInvalid } = useInvalidFocus<keyof Draft>();
  const full = { ...draft, position: draft.position ?? String(nextPosition) };
  const wrong = problems(full);
  const errors = checked ? wrong : {};
  const set = (k: keyof Draft) => (v: string) => setDraft((d) => ({ ...d, [k]: v }));

  const save = async () => {
    setChecked(true);
    setError(null);
    if (focusInvalid(Object.fromEntries(FIELDS.map((k) => [k, wrong[k]])))) return;
    await run('save', async () => {
      try {
        await savePartner({
          id: partner?.id,
          name: full.name.trim(),
          discount: full.discount.trim(),
          category: full.category.trim(),
          address: full.address.trim(),
          url: full.url.trim(),
          sortOrder: Number(full.position),
        });
        onDone(full.name.trim());
      } catch (e) {
        reportFailure('partnerSave', e);
        // Saving an edit twice is harmless. Adding twice makes a second partner, and partners can only be hidden.
        const unsure = !partner && e instanceof SaveTimeoutError && e.mayHaveSaved;
        setError(unsure ? "We can't tell if that was saved. Look for it in the list before you add it again." : saveErrorText(e, "Couldn't save the partner.", true));
      }
    });
  };

  const input = (k: keyof Draft) => ({ ref: field(k), value: full[k], onChangeText: set(k), error: errors[k], onSubmitEditing: () => void save() });

  return (
    <View style={styles.form}>
      <SectionTitle>{partner ? `Edit ${partner.name}` : 'Add partner'}</SectionTitle>
      <Field label="Name" {...input('name')} autoFocus={!!partner} />
      <Field label="Discount" {...input('discount')} placeholder="10% off with your card" />
      <Field label="Category" {...input('category')} placeholder="Food" />
      <Field label="Address (optional)" {...input('address')} />
      <Field label="Website (optional)" {...input('url')} placeholder="example.com" autoCapitalize="none" autoCorrect={false} />
      <Field
        label="Position in list (1 = first)"
        {...input('position')}
        hint="Within its category. Partners with the same number go by name."
        keyboardType="numeric"
      />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button label={partner ? 'Save changes' : 'Add partner'} busy={busy !== null} onPress={() => void save()} />
      {onCancel ? <Button label="Cancel" variant="secondary" disabled={busy !== null} onPress={onCancel} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ form: { gap: space.md } });
