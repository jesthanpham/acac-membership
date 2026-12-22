import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { CsvError, MemberCsvRow } from '@/domain/csv';
import { Icon, Notice, Stat } from '@/ui/kit';
import { color, hairline, radius, space, touch, type } from '@/ui/theme';

const PREVIEW_ROWS = 5;

/** What the pasted or picked list was read as, before anything is saved. */
export function ImportPreview({ rows, errors }: { rows: MemberCsvRow[]; errors: CsvError[] }) {
  return (
    <View style={styles.block}>
      <View style={styles.stats}>
        <Stat label="Ready to import" value={rows.length} />
        <Stat label="Lines skipped" value={errors.length} />
      </View>
      {rows.length ? (
        <PeopleTable rows={rows} />
      ) : (
        <Notice tone="error">{errors[0] ? `Nobody to import. Line ${errors[0].line}: ${errors[0].message}.` : 'Nobody to import. The list only has a header line.'}</Notice>
      )}
      {errors.length ? <SkippedLines errors={errors} /> : null}
    </View>
  );
}

function PeopleTable({ rows }: { rows: MemberCsvRow[] }) {
  const more = rows.length - PREVIEW_ROWS;
  return (
    <View style={styles.table}>
      <View style={[styles.row, styles.head]}>
        <Text style={[styles.name, styles.headText]}>Name</Text>
        <Text style={[styles.email, styles.headText]}>Email</Text>
      </View>
      {rows.slice(0, PREVIEW_ROWS).map((r) => (
        <View key={r.email} style={styles.row}>
          <Text numberOfLines={1} style={styles.name}>
            {r.name}
          </Text>
          <Text numberOfLines={1} style={styles.email}>
            {r.email}
          </Text>
        </View>
      ))}
      {more > 0 ? <Text style={styles.more}>{`and ${more} more`}</Text> : null}
    </View>
  );
}

function SkippedLines({ errors }: { errors: CsvError[] }) {
  const [open, setOpen] = useState(false);
  const label = errors.length === 1 ? '1 line will be skipped' : `${errors.length} lines will be skipped`;
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel={label} aria-expanded={open} onPress={() => setOpen((o) => !o)} style={styles.toggle}>
        <Icon name="warning" size={20} tint={color.warning} />
        <Text style={styles.toggleText}>{label}</Text>
        <Text style={styles.toggleAction}>{open ? 'Hide' : 'Show'}</Text>
      </Pressable>
      {open ? (
        <View style={styles.lines}>
          {errors.map((e, i) => (
            <Text key={i} style={styles.line}>{`Line ${e.line}: ${e.message}`}</Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.md },
  stats: { flexDirection: 'row', gap: space.sm },
  table: { backgroundColor: color.surface, borderWidth: hairline, borderColor: color.line, borderRadius: radius.md, overflow: 'hidden' },
  row: { flexDirection: 'row', gap: space.md, paddingHorizontal: space.md, paddingVertical: space.sm, borderBottomWidth: hairline, borderBottomColor: color.line },
  head: { backgroundColor: color.sunken },
  headText: { ...type.smallStrong, color: color.ink },
  name: { ...type.small, color: color.ink, flex: 2 },
  email: { ...type.small, color: color.muted, flex: 3 },
  more: { ...type.small, color: color.muted, paddingHorizontal: space.md, paddingVertical: space.sm },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touch },
  toggleText: { ...type.bodyStrong, color: color.warning, flex: 1 },
  toggleAction: { ...type.bodyStrong, color: color.brand },
  lines: { gap: space.xs, paddingBottom: space.sm },
  line: { ...type.small, color: color.ink },
});
