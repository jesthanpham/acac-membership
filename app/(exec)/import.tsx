import * as DocumentPicker from 'expo-document-picker';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/useSession';
import { importMemberList, type ImportReport, type MemberToImport } from '@/data/imports';
import { parseMemberCsv } from '@/domain/csv';
import { formatYear, membershipYear, shiftYear } from '@/domain/membershipYear';
import { NO_SERVER_TIME, serverDate } from '@/domain/serverClock';
import { ImportPreview } from '@/exec/ImportPreview';
import { ImportOutcome, ImportSummary, mergeReports } from '@/exec/ImportSummary';
import { OwnerOnly } from '@/exec/OwnerOnly';
import { useSaving } from '@/exec/useSaving';
import { reportFailure } from '@/report/reportFailure';
import { Button, Field } from '@/ui/form';
import { ConfirmSheet, LiveRegion, Notice, ScreenHeader, ScrollPage, TextTab, TextTabs } from '@/ui/kit';
import { color, space, type } from '@/ui/theme';

const NOTHING = { rows: [], errors: [] };

export default function ImportScreen() {
  return (
    <OwnerOnly job="importList" title="Import list">
      <Import />
    </OwnerOnly>
  );
}

function Import() {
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
      const read = file.file ? await file.file.text() : await (await fetch(file.uri)).text();
      // Excel's plain "CSV" isn't UTF-8, and read as UTF-8 every accented letter comes out as this character. An
      // import can't be corrected by importing again, so stop here.
      if (read.includes('\uFFFD')) {
        setError('That file has letters this page can’t read, like é. Save it as “CSV UTF-8” and choose it again, or paste the list instead.');
        return;
      }
      setText(read);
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
      } catch (e) {
        const noTime = e instanceof Error && e.message === NO_SERVER_TIME;
        if (!noTime) reportFailure('importStart', e);
        setError(noTime ? NO_SERVER_TIME : "Couldn't start the import, so nothing was saved. Check your connection and try again.");
      }
    });

  const startOver = () => {
    setReport(null);
    setText('');
    setFileName(null);
    setError(null);
  };

  const header = <ScreenHeader title="Import list" back={{ label: 'Back to More', onPress: () => router.dismissTo('/more') }} />;
  // Keyed, so it is the same region before and after the import and the result is announced.
  const live = (
    <LiveRegion key="live">
      {busy ? <Notice>{`Importing. ${done} saved so far. Keep this page open.`}</Notice> : report ? <ImportOutcome report={report} /> : null}
    </LiveRegion>
  );
  const problem = error ? <Notice tone="error">{error}</Notice> : null;

  if (report) {
    return (
      <ScrollPage>
        {header}
        {live}
        {problem}
        <ImportSummary report={report} busy={busy !== null} onRetry={() => void save(report.failed, report.year, report)} onAgain={startOver} />
      </ScrollPage>
    );
  }

  return (
    <ScrollPage>
      {header}
      <Text style={styles.note}>For people who already paid somewhere else. They are marked paid once they join with the same email and confirm it. Their card says Active after an exec approves their photo.</Text>
      <View style={styles.block}>
        <Text style={styles.label}>Membership year</Text>
        <TextTabs>
          <TextTab label={`This year, ${formatYear(thisYear)}`} selected={!next} onPress={() => !busy && setNext(false)} />
          <TextTab label={`Next year, ${formatYear(shiftYear(thisYear, 1))}`} selected={next} onPress={() => !busy && setNext(true)} />
        </TextTabs>
      </View>
      <View style={styles.block}>
        <Button label="Choose CSV file" icon="upload" variant="secondary" disabled={busy !== null} onPress={() => void pick()} />
        {fileName ? <Text style={styles.note}>{fileName}</Text> : null}
      </View>
      <Field
        label="Or paste the list"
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
      {live}
      <Button label={n ? `Import ${people}` : 'Import'} busy={busy !== null} disabled={n === 0} onPress={() => setAsking(true)} />
      <ConfirmSheet
        visible={asking}
        title={`Import ${people} for ${formatYear(year)}?`}
        body={`They count as paid once they join with the email on this list and confirm it. Anyone already on that year's list is left as they are.${next ? " People who haven't signed up yet this year stay on this year's list, so import them again later." : ''} You can't undo an import in the app.`}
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
});
