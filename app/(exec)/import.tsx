import { useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { importMembers, type ImportResult } from '@/data/imports';
import { parseMemberCsv } from '@/domain/csv';
import { formatYear, membershipYear } from '@/domain/membershipYear';
import { Button, Field } from '@/ui/form';
import { goBack } from '@/ui/goBack';
import { Notice, ScreenHeader, ScrollPage } from '@/ui/kit';
import { color, space, type } from '@/ui/theme';

const PREVIEW_ROWS = 10;

export default function ImportScreen() {
  const router = useRouter();
  const year = membershipYear(new Date());
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const parsed = useMemo(() => (text.trim() ? parseMemberCsv(text) : { rows: [], errors: [] }), [text]);
  const n = parsed.rows.length;

  const pick = async () => {
    setError(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'text/plain'], copyToCacheDirectory: true });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      const content = asset.file ? await asset.file.text() : await (await fetch(asset.uri)).text();
      setResult(null);
      setText(content);
    } catch {
      setError('Could not read that file.');
    }
  };

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await importMembers(parsed.rows, year));
      setText('');
    } catch {
      setError('Import did not finish. Check your connection and press Import again. Anyone already imported will be skipped.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollPage max={640}>
      <ScreenHeader title="Import list" back={{ label: 'Back to members', onPress: () => goBack(router) }} />
      <Text style={styles.year}>Importing for {formatYear(year)}</Text>
      <Text style={styles.note}>CSV with name and email columns. People on the list are activated when they sign up with that email.</Text>
      <Button label="Choose CSV file" secondary onPress={pick} />
      <Field
        label="CSV"
        value={text}
        onChangeText={(t) => {
          setResult(null);
          setText(t);
        }}
        placeholder="Paste CSV here (name,email)"
        multiline
        numberOfLines={6}
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.area}
      />
      {text.trim() ? (
        <View style={styles.block}>
          <Text style={styles.count}>{n === 1 ? '1 member ready to import' : `${n} members ready to import`}</Text>
          {parsed.errors.length ? (
            <View style={styles.block}>
              <Text style={styles.errorHead}>{parsed.errors.length === 1 ? '1 problem (skipped)' : `${parsed.errors.length} problems (skipped)`}</Text>
              {parsed.errors.map((e, i) => (
                <Notice key={i} tone="error">Line {e.line}: {e.message}</Notice>
              ))}
            </View>
          ) : null}
          {parsed.rows.slice(0, PREVIEW_ROWS).map((r) => (
            <Text key={r.email} style={styles.row}>{r.name} · {r.email}</Text>
          ))}
          {n > PREVIEW_ROWS ? <Text style={styles.note}>…and {n - PREVIEW_ROWS} more</Text> : null}
        </View>
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {result ? (
        <Notice>
          Added {result.added} · Renewed {result.renewed} (from an earlier year) · Skipped {result.skipped} (already imported)
        </Notice>
      ) : null}
      <Button label="Import" disabled={busy || n === 0} onPress={run} />
    </ScrollPage>
  );
}

const styles = StyleSheet.create({
  year: { ...type.heading, color: color.ink },
  note: { ...type.body, color: color.muted },
  area: { minHeight: 132, textAlignVertical: 'top' },
  block: { gap: space.sm },
  count: { ...type.heading, color: color.ink },
  errorHead: { ...type.bodyStrong, color: color.bad },
  row: { ...type.body, color: color.ink, paddingVertical: 2, fontVariant: ['tabular-nums'] },
});
