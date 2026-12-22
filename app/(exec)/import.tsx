import * as DocumentPicker from 'expo-document-picker';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/useSession';
import { importMemberList, type ImportReport, type MemberToImport } from '@/data/imports';
import { parseMemberCsv } from '@/domain/csv';
import { formatYear, membershipYear, shiftYear } from '@/domain/membershipYear';
import { serverDate } from '@/domain/serverClock';
import { ImportPreview } from '@/exec/ImportPreview';
import { ImportSummary, mergeReports } from '@/exec/ImportSummary';
import { useSaving } from '@/exec/useSaving';
import { Button, Field } from '@/ui/form';
import { Chip, ConfirmSheet, Notice, ScreenHeader, ScrollPage } from '@/ui/kit';
import { color, space, type } from '@/ui/theme';

const NOTHING = { rows: [], errors: [] };

export default function ImportScreen() {
  const router = useRouter();
  const { uid, user } = useSession();
  const thisYear = membershipYear(serverDate());
  const [next, setNext] = useState(false);
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(0);
  const [report, setReport] = useState<ImportReport | null>(null);
  const { busy, run } = useSaving();

  const year = next ? shiftYear(thisYear, 1) : thisYear;
  const parsed = useMemo(() => (text.trim() ? parseMemberCsv(text) : NOTHING), [text]);
  const n = parsed.rows.length;
  const people = n === 1 ? '1 person' : `${n} people`;

  const pick = async () => {
    setError(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'text/plain'], copyToCacheDirectory: true });
      const file = res.canceled ? null : res.assets?.[0];
      if (!file) return;
      setText(file.file ? await file.file.text() : await (await fetch(file.uri)).text());
      setFileName(file.name);
    } catch {
      setError("Couldn't read that file. Save it as a CSV and try again.");
    }
  };

  const save = (rows: MemberToImport[], forYear: string, before: ImportReport | null) =>
    run('import', async () => {
      setAsking(false);
      setError(null);
      setDone(0);
      if (!uid) return setError('Sign in again to import the list.');
      try {
        const result = await importMemberList(rows, {
          execUid: uid,
          execName: user?.name,
          year: forYear,
          onChunk: (c) => setDone((d) => d + c.imported + c.renewed),
        });
        setReport(before ? mergeReports(before, result) : result);
      } catch {
        setError("Couldn't start the import, so nothing was saved. Check your connection and try again.");
      }
    });

  const startOver = () => {
    setReport(null);
    setText('');
    setFileName(null);
    setError(null);
  };

  const header = <ScreenHeader title="Import list" back={{ label: 'Back to More', onPress: () => router.dismissTo('/more') }} />;
  const progress = busy ? (
    <View accessibilityLiveRegion="polite">
      <Notice>{`Importing. ${done} saved so far. Keep this page open.`}</Notice>
    </View>
  ) : null;
  const problem = error ? <Notice tone="error">{error}</Notice> : null;

  if (report) {
    return (
      <ScrollPage>
        {header}
        {progress}
        {problem}
        <ImportSummary report={report} busy={busy !== null} onRetry={() => void save(report.failed, report.year, report)} onAgain={startOver} />
      </ScrollPage>
    );
  }

  return (
    <ScrollPage>
      {header}
      <Text style={styles.note}>For people who already paid somewhere else. Their card turns active when they join with the same email.</Text>
      <View style={styles.block}>
        <Text style={styles.label}>Membership year</Text>
        <View style={styles.years}>
          <Chip label={`This year, ${formatYear(thisYear)}`} selected={!next} onPress={() => !busy && setNext(false)} />
          <Chip label={`Next year, ${formatYear(shiftYear(thisYear, 1))}`} selected={next} onPress={() => !busy && setNext(true)} />
        </View>
      </View>
      <View style={styles.block}>
        <Button label="Choose CSV file" icon="upload" variant="secondary" disabled={busy !== null} onPress={() => void pick()} />
        {fileName ? <Text style={styles.note}>{fileName}</Text> : null}
      </View>
      <Field
        label="Or paste the list"
        accessibilityLabel="Or paste the list"
        value={text}
        onChangeText={(t) => {
          setText(t);
          setFileName(null);
          setError(null);
        }}
        editable={busy === null}
        placeholder={'name,email\nAnn Lee,ann@example.com'}
        hint="The first line has to name the columns, with one for the name and one for the email."
        multiline
        numberOfLines={5}
        autoCapitalize="none"
        autoCorrect={false}
      />
      {text.trim() ? <ImportPreview rows={parsed.rows} errors={parsed.errors} /> : null}
      {problem}
      {progress}
      <Button label={n ? `Import ${people}` : 'Import'} busy={busy !== null} disabled={n === 0} onPress={() => setAsking(true)} />
      <ConfirmSheet
        visible={asking}
        title={`Import ${people} for ${formatYear(year)}?`}
        body="They count as paid once they join with the email on this list. Anyone already on that year's list is left as they are. You can't undo an import in the app."
        confirmLabel="Import"
        onConfirm={() => void save(parsed.rows, year, null)}
        onCancel={() => setAsking(false)}
      />
    </ScrollPage>
  );
}

const styles = StyleSheet.create({
  note: { ...type.body, color: color.muted },
  block: { gap: space.sm },
  label: { ...type.smallStrong, color: color.ink },
  years: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
