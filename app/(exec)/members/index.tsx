import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { listPayments, listPhotosWaiting, searchMembers, type MemberRow } from '@/data/memberships';
import { formatYear, membershipYear } from '@/domain/membershipYear';
import { paymentsCsv } from '@/domain/paymentsCsv';
import { saveTextFile } from '@/ui/saveTextFile';
import { Button, Field } from '@/ui/form';
import { EmptyNote, Flag, ListRow, Notice, Page, ScreenHeader, TextButton, useWide } from '@/ui/kit';
import { color, space } from '@/ui/theme';

export default function Members() {
  const router = useRouter();
  const wide = useWide();
  const [q, setQ] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [rows, setRows] = useState<MemberRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportNote, setExportNote] = useState<{ tone: 'info' | 'warn' | 'error'; text: string } | null>(null);

  const exportPayments = async () => {
    const year = membershipYear(new Date());
    const label = formatYear(year);
    setExporting(true);
    setExportNote(null);
    try {
      const { rows: payments, truncated } = await listPayments(year);
      if (truncated) {
        setExportNote({ tone: 'error', text: `There are too many payments for ${label} to export at once. Nothing was saved.` });
      } else if (payments.length === 0) {
        setExportNote({ tone: 'info', text: `No payments recorded for ${label} yet.` });
      } else {
        await saveTextFile(`acac-payments-${year}.csv`, paymentsCsv(payments));
        const unknown = payments.filter((r) => r.note).length;
        setExportNote({
          tone: unknown ? 'warn' : 'info',
          text:
            `Saved ${payments.length} ${payments.length === 1 ? 'payment' : 'payments'} for ${label}.` +
            (unknown ? ` ${unknown} ${unknown === 1 ? 'row has' : 'rows have'} no user record. See the Note column.` : ''),
        });
      }
    } catch {
      setExportNote({ tone: 'error', text: 'Could not export payments. Check your connection.' });
    } finally {
      setExporting(false);
    }
  };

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

  const tools = (
    <View style={[styles.tools, wide && styles.toolsWide]}>
      <Button label="Scan QR" onPress={() => router.push('/scan-member' as Href)} />
      <View style={[styles.nav, wide && styles.navWide]}>
        <TextButton label="Events" onPress={() => router.push('/events' as Href)} />
        <TextButton label="Partners" onPress={() => router.push('/manage-partners' as Href)} />
        <TextButton label="Import list" onPress={() => router.push('/import' as Href)} />
      </View>
      <Field
        label="Search"
        value={q}
        onChangeText={(t) => {
          setWaiting(false);
          setQ(t);
        }}
        placeholder="Search name or email"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Button label="Photos waiting" compact secondary={!waiting} onPress={() => setWaiting((w) => !w)} />
      <Button label={exporting ? 'Preparing…' : 'Export payments'} compact secondary disabled={exporting} onPress={exportPayments} />
      {exportNote ? <Notice tone={exportNote.tone}>{exportNote.text}</Notice> : null}
    </View>
  );
  const list = (
    <View style={styles.list}>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <FlatList
        data={rows}
        keyExtractor={(r) => r.uid}
        ListEmptyComponent={<EmptyNote>{waiting ? 'No photos waiting.' : q.trim() ? 'No matches.' : ''}</EmptyNote>}
        renderItem={({ item }) => (
          <ListRow
            title={item.name}
            meta={
              <>
                {item.email}
                {item.pendingPhotoPath ? ' · ' : ''}
                {item.pendingPhotoPath ? <Flag>Photo pending</Flag> : null}
              </>
            }
            onPress={() => router.push(`/members/${item.uid}` as Href)}
          />
        )}
      />
    </View>
  );

  return (
    <Page max={wide ? 1040 : 640} gap={space.md}>
      <ScreenHeader title="Members" />
      {wide ? (
        <View style={styles.cols}>
          {tools}
          {list}
        </View>
      ) : (
        <>
          {tools}
          {list}
        </>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  tools: { gap: space.md },
  toolsWide: { width: 300 },
  nav: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  navWide: { justifyContent: 'flex-start', gap: space.md },
  cols: { flex: 1, flexDirection: 'row', gap: 56, alignItems: 'flex-start' },
  list: { flex: 1, width: '100%', borderTopWidth: 2, borderTopColor: color.ink },
});
