import { StyleSheet, Text, View } from 'react-native';
import type { ImportReport } from '@/data/imports';
import { formatYear } from '@/domain/membershipYear';
import { Button } from '@/ui/form';
import { Notice, SectionTitle, Stat } from '@/ui/kit';
import { color, space, type } from '@/ui/theme';

/** Add a second try's numbers to the first one's. Whoever failed the first time was in the second. */
export function mergeReports(first: ImportReport, retry: ImportReport): ImportReport {
  return {
    year: retry.year,
    imported: first.imported + retry.imported,
    renewed: first.renewed + retry.renewed,
    linked: first.linked + retry.linked,
    skipped: first.skipped + retry.skipped,
    failed: retry.failed,
    chunks: retry.chunks,
  };
}

const people = (n: number) => (n === 1 ? '1 person' : `${n} people`);

/** How an import went. Stays until the exec starts another one. */
export function ImportSummary({ report, busy, onRetry, onAgain }: { report: ImportReport; busy: boolean; onRetry: () => void; onAgain: () => void }) {
  const { imported, renewed, linked, skipped, failed, year } = report;
  const saved = imported + renewed;
  const broken = report.chunks.filter((c) => c.failed.length);
  return (
    <View style={styles.block}>
      <View accessibilityLiveRegion="polite">
        {failed.length ? (
          <Notice tone={saved ? 'warn' : 'error'}>{`${people(failed.length)} couldn't be imported. ${saved ? `The other ${people(saved)} went through.` : 'Nothing was saved.'}`}</Notice>
        ) : (
          <Notice tone="success">{saved ? `Imported ${people(saved)} for ${formatYear(year)}.` : `Everyone was already on the ${formatYear(year)} list.`}</Notice>
        )}
      </View>
      <View style={styles.stats}>
        <Stat label="New" value={imported} />
        <Stat label="Renewed" value={renewed} />
        <Stat label="Already listed" value={skipped} />
      </View>
      {linked ? (
        <Text style={styles.text}>{`${people(linked)} already had an account matched last year, so ${linked === 1 ? 'their card is' : 'their cards are'} active now.`}</Text>
      ) : null}
      {broken.length ? (
        <View style={styles.failed}>
          <SectionTitle>Not imported</SectionTitle>
          {broken.map((c, i) => (
            <View key={i}>
              {c.reason ? <Text style={styles.reason}>{c.reason}</Text> : null}
              {c.failed.map((f, k) => (
                <Text key={k} style={styles.text}>{`${f.name} (${f.email})`}</Text>
              ))}
            </View>
          ))}
          <Button label={`Try ${people(failed.length)} again`} busy={busy} onPress={onRetry} />
        </View>
      ) : null}
      <Button label="Import another list" variant="secondary" disabled={busy} onPress={onAgain} />
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.lg },
  stats: { flexDirection: 'row', gap: space.sm },
  failed: { gap: space.md },
  reason: { ...type.bodyStrong, color: color.error },
  text: { ...type.body, color: color.ink },
});
