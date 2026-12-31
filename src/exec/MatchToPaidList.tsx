import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { linkImport, searchImports, type ImportRow } from '@/data/imports';
import { ALREADY_PAID } from '@/data/memberships';
import { isPaid } from '@/domain/cardStatus';
import { normalizeEmail } from '@/domain/email';
import { formatYear } from '@/domain/membershipYear';
import type { UserDoc } from '@/types';
import { Button, Field } from '@/ui/form';
import { Icon } from '@/ui/Icon';
import { ConfirmSheet, EmptyNote, ListRow, Notice, SkeletonRows } from '@/ui/kit';
import { color, hairline, radius, space, touch, type } from '@/ui/theme';
import type { SectionProps } from './useMember';

/** Whether the member has confirmed their email, as far as the server has said. */
export type EmailStatus = 'checking' | 'confirmed' | 'unconfirmed' | 'failed';

const sameName = (a: string, b: string) => {
  const plain = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  return plain(a) === plain(b);
};

function emailLine(status: EmailStatus, sameEmail: boolean): string {
  if (status === 'unconfirmed') return 'Email not confirmed.';
  if (status !== 'confirmed') return "Couldn't check yet whether their email is confirmed.";
  return sameEmail ? 'Email confirmed.' : "Their account email is confirmed, but that doesn't show this entry is theirs.";
}

const SEARCH_DELAY_MS = 250;

const KNOWN: Record<string, string> = {
  'Already linked': 'That entry is already matched to someone else.',
  'Not on the imported list': 'That entry is no longer on the paid list.',
  'That list entry is for a different year': 'That entry is for a different year.',
  'List entry changed, check again': 'Nothing was saved: that list entry just changed. Find it again and check the name.',
  [ALREADY_PAID]: 'They are already marked paid.',
};

type Found = { q: string; attempt: number; rows: ImportRow[] | null };

/** For someone who is on the imported paid list under another email: find their entry and use it as the payment. */
export function MatchToPaidList({ uid, member, year, exec, busy, change, onNote, emailStatus }: SectionProps & { member: UserDoc; year: string; emailStatus: EmailStatus }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [found, setFound] = useState<Found | null>(null);
  const [pick, setPick] = useState<ImportRow | null>(null);
  const [idChecked, setIdChecked] = useState(false);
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
    if (!pick || !idChecked) return;
    onNote(null);
    setError(null);
    const res = await change({
      key: 'match',
      write: () => linkImport(pick.email, uid, exec.uid, exec.name, { idCheckedName: pick.name }),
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

  const listName = pick?.name.trim() ?? '';
  const current = found?.q === search && found.attempt === attempt ? found : null;
  return (
    <View style={styles.section}>
      <Field label="Find them on the paid list" icon="search" value={q} onChangeText={setQ} placeholder="Name or email" autoCapitalize="none" autoCorrect={false} autoFocus />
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
            <ListRow key={r.email} title={r.name} meta={r.email} chevron onPress={() => { setError(null); setIdChecked(false); setPick(r); }} />
          ))}
        </View>
      )}
      <Button label="Close search" variant="quiet" compact onPress={close} />
      <ConfirmSheet
        visible={pick !== null}
        title={`Match ${member.name} to ${pick?.name ?? ''}?`}
        body={`${pick?.email ?? ''} is on the ${formatYear(year)} paid list. This marks ${member.name} paid, and nobody else can use that entry.${member.pendingPhotoPath ? " It doesn't approve their new photo." : ''}`}
        confirmLabel="Match"
        confirmDisabled={!idChecked}
        busy={busy === 'match'}
        error={error}
        onConfirm={() => void match()}
        onCancel={() => setPick(null)}
      >
        {pick ? (
          <>
            <Text style={styles.line}>{emailLine(emailStatus, normalizeEmail(member.email) === pick.email)}</Text>
            {!listName ? (
              <Notice tone="warn">{"This entry has no name to check their ID against, so it can't be matched."}</Notice>
            ) : (
              <>
                {sameName(member.name, listName) ? null : <Notice tone="warn">{`Names differ. Account: ${member.name}. Paid list: ${listName}.`}</Notice>}
                <IdCheck label={`I checked their ID and it says ${listName}`} checked={idChecked} disabled={busy !== null} onToggle={() => setIdChecked((v) => !v)} />
              </>
            )}
          </>
        ) : null}
      </ConfirmSheet>
    </View>
  );
}

function IdCheck({ label, checked, disabled, onToggle }: { label: string; checked: boolean; disabled: boolean; onToggle: () => void }) {
  // The web only presses buttons with the space bar, and a checkbox is expected to take it.
  const spaceKey = { onKeyUp: (e: { key: string }) => e.key === ' ' && !disabled && onToggle() } as object;
  return (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={label} aria-checked={checked} disabled={disabled} onPress={onToggle} style={styles.check} {...spaceKey}>
      <View style={[styles.box, checked && styles.boxOn]}>{checked ? <Icon name="check" size={16} tint={color.onDark} /> : null}</View>
      <Text style={styles.checkText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.md },
  line: { ...type.body, color: color.muted },
  // The padding keeps the focus ring inside the sheet's scroll area.
  check: { minHeight: touch, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.xs },
  box: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', borderWidth: hairline, borderColor: color.lineStrong, borderRadius: radius.sm, backgroundColor: color.surface },
  boxOn: { backgroundColor: color.brand, borderColor: color.brand },
  checkText: { ...type.bodyStrong, color: color.ink, flex: 1 },
});
