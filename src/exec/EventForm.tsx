import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { isCalendarDate } from '@/domain/calendarDate';
import { Button, Field } from '@/ui/form';
import { Notice } from '@/ui/kit';
import { space } from '@/ui/theme';
import { useInvalidFocus } from '@/ui/useInvalidFocus';
import { DateField } from './DateField';
import { useSaving } from './useSaving';

const MAX_NAME = 120;

/**
 * Name and date of an event, for creating and editing.
 * - `onSave`: resolves to null when saved, or to what went wrong
 * - `onCancel`: adds a Cancel button
 */
export function EventForm({ initial, submitLabel, onSave, onCancel }: {
  initial: { name: string; date: string };
  submitLabel: string;
  onSave: (event: { name: string; date: string }) => Promise<string | null>;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [date, setDate] = useState(initial.date);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useSaving();
  const { field, focusInvalid } = useInvalidFocus<'name' | 'date'>();

  const nameError = !name.trim() ? 'Give the event a name.' : name.trim().length > MAX_NAME ? `Use ${MAX_NAME} characters or fewer.` : null;
  const dateError = isCalendarDate(date) ? null : 'Pick a real date.';

  const save = async () => {
    setChecked(true);
    setError(null);
    if (focusInvalid({ name: nameError, date: dateError })) return;
    await run('save', async () => setError(await onSave({ name: name.trim(), date })));
  };

  return (
    <View style={styles.form}>
      <Field
        ref={field('name')}
        label="Event name"
        value={name}
        onChangeText={setName}
        onSubmitEditing={() => void save()}
        placeholder="Welcome Night"
        error={checked ? nameError : null}
      />
      <DateField ref={field('date')} label="Event date" value={date} onChange={setDate} onSubmit={() => void save()} error={checked ? dateError : null} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button label={submitLabel} busy={busy !== null} onPress={() => void save()} />
      {onCancel ? <Button label="Cancel" variant="secondary" disabled={busy !== null} onPress={onCancel} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ form: { gap: space.md } });
