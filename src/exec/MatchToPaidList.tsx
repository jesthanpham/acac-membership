import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { linkImport, searchImports, type ImportRow } from '@/data/imports';
import { ALREADY_PAID } from '@/data/memberships';
import { isPaid } from '@/domain/cardStatus';
import { formatYear } from '@/domain/membershipYear';
import type { UserDoc } from '@/types';
import { Button, Field } from '@/ui/form';
import { ConfirmSheet, EmptyNote, ListRow, Notice, SkeletonRows } from '@/ui/kit';
import { space } from '@/ui/theme';
import type { SectionProps } from './useMember';

const SEARCH_DELAY_MS = 250;

const KNOWN: Record<string, string> = {
  'Already linked': 'That entry is already matched to someone else.',
  'Not on the imported list': 'That entry is no longer on the paid list.',
  'That list entry is for a different year': 'That entry is for a different year.',
  [ALREADY_PAID]: 'They are already marked paid.',
};

type Found = { q: string; attempt: number; rows: ImportRow[] | null };

/** For someone who is on the imported paid list under another email: find their entry and use it as the payment. */
export function MatchToPaidList({ uid, member, year, exec, busy, change, onNote }: SectionProps & { member: UserDoc; year: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [found, setFound] = useState<Found | null>(null);
  const [pick, setPick] = useState<ImportRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const search = q.trim();

  useEffect(() => {
    if (!open || !search) return;
    let live = true;
    const t = setTimeout(() => {
      searchImports(search, year).then(
        (rows) => live && setFound({ q: search, attempt, rows }),
        () => live && setFound({ q: search, attempt, rows: null }),
      );
    }, SEARCH_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [open, search, year, attempt]);

  if (!open) return <Button label="Match to paid list" variant="secondary" disabled={busy !== null} onPress={() => setOpen(true)} />;

  const close = () => {
    setOpen(false);
    setQ('');
    setFound(null);
  };

  const match = async () => {
    if (!pick) return;
    onNote(null);
    setError(null);
    const res = await change({
      key: 'match',
      write: () => linkImport(pick.email, uid, exec.uid, exec.name),
      done: (now) => isPaid(now.membership),
      failed: "Couldn't match them.",
      known: KNOWN,
    });
    if (!res) return;
    if (!res.ok && !res.outdated) return setError(res.text);
    setPick(null);
    // The list changed under us: look again.
    setAttempt((n) => n + 1);
    onNote(res.ok ? { tone: 'success', text: `Matched to ${pick.name} on the paid list.` } : { tone: 'warn', text: res.text });
  };

  const current = found?.q === search && found.attempt === attempt ? found : null;
  return (
    <View style={styles.section}>
      <Field label="Find them on the paid list" accessibilityLabel="Find them on the paid list" icon="search" value={q} onChangeText={setQ} placeholder="Name or email" autoCapitalize="none" autoCorrect={false} autoFocus />
      {!search ? null : !current ? (
        <SkeletonRows rows={2} avatar={false} label="Searching the paid list" />
      ) : !current.rows ? (
        <>
          <Notice tone="error">{"Couldn't search the paid list. Check your connection."}</Notice>
          <Button label="Search again" variant="secondary" onPress={() => setAttempt((n) => n + 1)} />
        </>
      ) : current.rows.length === 0 ? (
        <EmptyNote>{`Nobody free on the ${formatYear(year)} list matches “${search}”.`}</EmptyNote>
      ) : (
        <View>
          {current.rows.map((r) => (
            <ListRow key={r.email} title={r.name} meta={r.email} chevron onPress={() => { setError(null); setPick(r); }} />
          ))}
        </View>
      )}
      <Button label="Close search" variant="quiet" compact onPress={close} />
      <ConfirmSheet
        visible={pick !== null}
        title={`Match ${member.name} to ${pick?.name ?? ''}?`}
        body={`${pick?.email ?? ''} is on the ${formatYear(year)} paid list. This marks ${member.name} paid, and nobody else can use that entry.${member.pendingPhotoPath ? " It doesn't approve their new photo." : ''}`}
        confirmLabel="Match"
        busy={busy === 'match'}
        error={error}
        onConfirm={() => void match()}
        onCancel={() => setPick(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({ section: { gap: space.md } });
