import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { listPayments, listPaymentYears } from '@/data/memberships';
import { formatYear, membershipYear } from '@/domain/membershipYear';
import { paymentsCsv } from '@/domain/paymentsCsv';
import { serverDate } from '@/domain/serverClock';
import { reportFailure } from '@/report/reportFailure';
import { ConfirmSheet, TextButton, TextTab, TextTabs } from '@/ui/kit';
import { saveTextFile } from '@/ui/saveTextFile';
import { color, touch, type } from '@/ui/theme';
import { useSaving } from './useSaving';

export type ExportNote = { tone: 'success' | 'warn'; text: string };

/** The "Export payments" link and its sheet, which asks for the year. `onNote`: what was saved, or null on opening. */
export function ExportPayments({ onNote }: { onNote: (note: ExportNote | null) => void }) {
  const [open, setOpen] = useState(false);
  const [years, setYears] = useState<string[] | null>(null);
  const [yearsFailed, setYearsFailed] = useState(false);
  const [year, setYear] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useSaving();

  const show = async () => {
    const current = membershipYear(serverDate());
    onNote(null);
    setError(null);
    setYear(current);
    setYearsFailed(false);
    setOpen(true);
    try {
      const found = await listPaymentYears();
      setYears([...new Set([current, ...found])].sort().reverse());
    } catch (e) {
      reportFailure('paymentYears', e);
      setYears([current]);
      setYearsFailed(true);
    }
  };

  const save = () =>
    run('export', async () => {
      const label = formatYear(year);
      setError(null);
      try {
        const { rows, truncated } = await listPayments(year);
        if (truncated) return setError(`There are too many payments for ${label} to export at once. Nothing was saved.`);
        if (rows.length === 0) return setError(`No payments recorded for ${label} yet.`);
        await saveTextFile(`acac-payments-${year}.csv`, paymentsCsv(rows));
        const unknown = rows.filter((r) => r.note).length;
        onNote({
          tone: unknown ? 'warn' : 'success',
          text:
            `Saved ${rows.length} ${rows.length === 1 ? 'row' : 'rows'} for ${label}.` +
            (unknown ? ` ${unknown} ${unknown === 1 ? 'needs' : 'need'} a look: see the Note column.` : ''),
        });
        setOpen(false);
      } catch (e) {
        reportFailure('exportPayments', e);
        setError("Couldn't export the payments. Check your connection and try again.");
      }
    });

  return (
    <>
      <TextButton label="Export payments" tone="tool" onPress={() => void show()} />
      <ConfirmSheet
        visible={open}
        title="Export payments"
        body="Saves a spreadsheet (CSV) of who paid, how, and which exec recorded it. Undone payments and people who haven't signed up are included and marked."
        confirmLabel="Save CSV"
        busy={busy !== null}
        error={error}
        onConfirm={() => void save()}
        onCancel={() => setOpen(false)}
      >
        <View style={styles.years}>
          {years ? (
            <TextTabs>
              {years.map((y) => (
                <TextTab
                  key={y}
                  label={formatYear(y)}
                  selected={y === year}
                  onPress={() => {
                    if (busy) return;
                    setYear(y);
                    setError(null);
                  }}
                />
              ))}
            </TextTabs>
          ) : (
            <Text style={styles.note}>Loading years…</Text>
          )}
        </View>
        {yearsFailed ? <Text style={styles.note}>{"Couldn't load earlier years. Check your connection."}</Text> : null}
      </ConfirmSheet>
    </>
  );
}

const styles = StyleSheet.create({
  years: { minHeight: touch, justifyContent: 'center' },
  note: { ...type.small, color: color.muted },
});
