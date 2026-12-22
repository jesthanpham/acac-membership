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
    kept: [...(first.kept ?? []), ...(retry.kept ?? [])],
    failed: retry.failed,
    chunks: retry.chunks,
  };
}

const WHY_KEPT = { 'not-signed-up': "hasn't signed up yet", matched: 'matched by hand, try again after January 1' } as const;

const people = (n: number) => (n === 1 ? '1 person' : `${n} people`);

/** How an import went, in one line. Shown above `ImportSummary`. */
export function ImportOutcome({ report }: { report: ImportReport }) {
  const { failed, year } = report;
  const saved = report.imported + report.renewed;
  if (failed.length) {
    return (
      <Notice tone={saved ? 'warn' : 'error'}>{`${people(failed.length)} couldn't be imported. ${saved ? `The other ${people(saved)} went through.` : 'Nothing was saved.'}`}</Notice>
    );
  }
  if (saved) return <Notice tone="success">{`Imported ${people(saved)} for ${formatYear(year)}.`}</Notice>;
  if (report.kept?.length) return <Notice tone="warn">{`Nobody new was added to the ${formatYear(year)} list.`}</Notice>;
  return <Notice tone="success">{`Everyone was already on the ${formatYear(year)} list.`}</Notice>;
}

/** The numbers and names behind it. Stays until the exec starts another import. */
export function ImportSummary({ report, busy, onRetry, onAgain }: { report: ImportReport; busy: boolean; onRetry: () => void; onAgain: () => void }) {
  const { imported, renewed, linked, skipped, failed, kept = [] } = report;
  const broken = report.chunks.filter((c) => c.failed.length);
  return (
    <View style={styles.block}>
      <View style={styles.stats}>
        <Stat label="New" value={imported} />
        <Stat label="Renewed" value={renewed} />
        <Stat label="Already listed" value={skipped - kept.length} />
      </View>
      {linked ? (
        <Text style={styles.text}>{`${people(linked)} already had an account matched last year, so ${linked === 1 ? 'their card is' : 'their cards are'} active now.`}</Text>
      ) : null}
      {kept.length ? (
        <View>
          <SectionTitle>Left on this year&apos;s list</SectionTitle>
          <Text style={styles.text}>{"They still need this year's entry, so import them for next year later."}</Text>
          {kept.map((k) => (
            <Text key={k.email} style={styles.text}>{`${k.name} (${k.email}): ${WHY_KEPT[k.why]}`}</Text>
          ))}
        </View>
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
