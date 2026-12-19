import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/useSession';
import { approvePhoto, getMembership, getUser, markPaid, PHOTO_CHANGED, setRole } from '@/data/memberships';
import { linkImport, searchImports, type ImportRow } from '@/data/imports';
import { photoDownloadUrl } from '@/data/photos';
import { formatYear, membershipYear } from '@/domain/membershipYear';
import type { MembershipDoc, PaymentMethod, UserDoc } from '@/types';
import { Button, Field } from '@/ui/form';
import { EmptyNote, ListRow, Notice, ScreenHeader, ScrollPage, useWide } from '@/ui/kit';
import { color, radius, space, type } from '@/ui/theme';
import { goBack } from '@/ui/goBack';

const METHOD_LABEL: Record<PaymentMethod, string> = { cash: 'cash', etransfer: 'e-transfer', imported: 'imported' };

export default function MemberDetail() {
  const { uid } = useLocalSearchParams<{ uid: string }>();
  const router = useRouter();
  const wide = useWide();
  const { uid: execUid } = useSession();
  const [member, setMember] = useState<UserDoc | null>(null);
  const [membership, setMembership] = useState<MembershipDoc | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRole, setConfirmRole] = useState(false);
  const [confirmPay, setConfirmPay] = useState<'cash' | 'etransfer' | null>(null);
  const [linking, setLinking] = useState(false);
  const [linkQ, setLinkQ] = useState('');
  const [linkRows, setLinkRows] = useState<ImportRow[]>([]);
  const [linkPick, setLinkPick] = useState<ImportRow | null>(null);
  const year = membershipYear(new Date());

  const load = useCallback(async (): Promise<'paid' | 'unpaid' | 'error'> => {
    try {
      const [u, m] = await Promise.all([getUser(uid), getMembership(uid, year)]);
      setMember(u);
      setMembership(m);
      const path = u?.pendingPhotoPath ?? u?.photoPath ?? null;
      setPhotoUrl(path ? await photoDownloadUrl(path).catch(() => null) : null);
      setError(null);
      return m ? 'paid' : 'unpaid';
    } catch {
      setError('Could not load this member. Check your connection.');
      return 'error';
    } finally {
      setLoaded(true);
    }
  }, [uid, year]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  useEffect(() => {
    if (!linking) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const rows = await searchImports(linkQ);
        if (!cancelled) setLinkRows(rows);
      } catch {
        if (!cancelled) setError('Could not search the imported list.');
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [linking, linkQ]);

  const doLink = async (row: ImportRow) => {
    setBusy(true);
    setError(null);
    try {
      await linkImport(row.email, uid, execUid!);
      setLinking(false);
      setLinkPick(null);
      setLinkQ('');
      await load();
    } catch (e) {
      setLinkPick(null);
      const msg = e instanceof Error ? e.message : '';
      const known = ['Already linked', 'Not on the imported list', 'Already paid for this year', 'That list entry is for a different year'];
      // Reload first (it clears the error), then show why the link failed.
      if ((await load()) !== 'error') setError(known.includes(msg) ? msg : 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const act = async (fn: () => Promise<void>, payment = false) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      // Reload either way: another exec (or a double tap) may already have recorded the payment,
      // or the member may have sent a different photo since this screen loaded.
      const state = await load();
      if (e instanceof Error && e.message === PHOTO_CHANGED && state !== 'error') setError('Their photo just changed — check it again.');
      else if (state === 'paid' && payment) setError('Already marked paid by another exec.');
      else if (state !== 'error') setError('That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const backLink = { label: 'Back to members', onPress: () => goBack(router) };
  if (!loaded) return <ScrollPage max={720}><Text style={styles.loading}>Loading…</Text></ScrollPage>;
  if (!member) {
    return (
      <ScrollPage max={720}>
        <ScreenHeader title="Member" back={backLink} />
        <Notice tone="error">{error ?? 'Member not found.'}</Notice>
      </ScrollPage>
    );
  }

  // The exact pending photo on screen: payment and approval only go through if it is still the pending one.
  const seenPending = member.pendingPhotoPath ?? null;
  const nextRole = member.role === 'exec' ? 'member' : 'exec';
  const roleLabel = member.role === 'exec' ? 'Remove exec' : 'Make exec';
  return (
    <ScrollPage max={wide ? 960 : 520} gap={space.lg}>
      <ScreenHeader title={member.name} back={backLink} />
      <View style={[styles.layout, wide && styles.layoutWide]}>
        <View style={[styles.photoColumn, wide && styles.photoColumnWide]}>
          {photoUrl ? (
            <Image source={{ uri: photoUrl }} style={styles.photo} accessibilityLabel={member.pendingPhotoPath ? 'Pending photo' : 'Member photo'} />
          ) : (
            <View style={[styles.photo, styles.noPhoto]}><Text style={styles.noPhotoText}>No photo</Text></View>
          )}
        </View>
        <View style={styles.info}>
          <Text style={styles.email}>{member.email}{member.role === 'exec' ? ' · exec' : ''}</Text>
          <Text style={[styles.status, membership ? styles.active : styles.pending]}>{membership ? 'ACTIVE' : 'Pending payment'}</Text>
          {error ? <Notice tone="error">{error}</Notice> : null}

          {membership ? (
            <Text style={styles.paid}>
              Paid for {formatYear(membership.year)} · {METHOD_LABEL[membership.method]}
            </Text>
          ) : (
            <>
              {confirmPay ? (
                // Payments can't be undone in the app, so a mis-tap must not record one.
                <View style={styles.confirm}>
                  <Text style={styles.confirmText}>Mark {member.name} paid by {METHOD_LABEL[confirmPay]}?</Text>
                  <Button
                    label="Confirm"
                    disabled={busy}
                    onPress={() => {
                      const method = confirmPay;
                      setConfirmPay(null);
                      void act(() => markPaid(uid, method, execUid!, seenPending), true);
                    }}
                  />
                  <Button label="Cancel" secondary onPress={() => setConfirmPay(null)} />
                </View>
              ) : (
                <View style={styles.pay}>
                  <Button label="Paid · cash" disabled={busy} onPress={() => { setConfirmRole(false); setConfirmPay('cash'); }} />
                  <Button label="Paid · e-transfer" disabled={busy} onPress={() => { setConfirmRole(false); setConfirmPay('etransfer'); }} />
                </View>
              )}
              {linking ? (
                <View style={styles.confirm}>
                  <Field value={linkQ} onChangeText={setLinkQ} placeholder="Search imported email" autoCapitalize="none" autoCorrect={false} />
                  {linkPick ? (
                    <>
                      <Text style={styles.confirmText}>Link {member.name} to {linkPick.name} ({linkPick.email})?</Text>
                      <Button label="Confirm link" disabled={busy} onPress={() => doLink(linkPick)} />
                      <Button label="Cancel" secondary onPress={() => setLinkPick(null)} />
                    </>
                  ) : (
                    <>
                      {linkRows.map((r) => (
                        <ListRow key={r.email} title={`${r.name} · ${r.email}`} onPress={() => setLinkPick(r)} />
                      ))}
                      {linkQ.trim() && !linkRows.length ? <EmptyNote>No unclaimed matches.</EmptyNote> : null}
                      <Button label="Close" secondary onPress={() => setLinking(false)} />
                    </>
                  )}
                </View>
              ) : (
                <Button label="Link to imported member" secondary disabled={busy} onPress={() => setLinking(true)} />
              )}
            </>
          )}
          {seenPending ? <Button label="Approve photo" secondary disabled={busy} onPress={() => act(() => approvePhoto(uid, seenPending))} /> : null}

          {uid !== execUid ? (
            confirmRole ? (
              <View style={styles.confirm}>
                <Text style={styles.confirmText}>{nextRole === 'exec' ? `Make ${member.name} an exec?` : `Remove ${member.name} as exec?`}</Text>
                <Button
                  label="Confirm"
                  disabled={busy}
                  onPress={() => act(async () => {
                    await setRole(uid, nextRole);
                    setConfirmRole(false);
                  })}
                />
                <Button label="Cancel" secondary onPress={() => setConfirmRole(false)} />
              </View>
            ) : (
              <Button label={roleLabel} secondary onPress={() => { setConfirmPay(null); setConfirmRole(true); }} />
            )
          ) : null}
        </View>
      </View>
    </ScrollPage>
  );
}

const styles = StyleSheet.create({
  loading: { ...type.heading, color: color.muted, paddingVertical: space.xl },
  layout: { gap: space.lg },
  layoutWide: { flexDirection: 'row', alignItems: 'flex-start', gap: 48 },
  photoColumn: { width: '100%', gap: space.sm },
  photoColumnWide: { width: 380 },
  photo: { width: '100%', aspectRatio: 1, borderRadius: radius.lg, backgroundColor: color.line },
  noPhoto: { alignItems: 'center', justifyContent: 'center' },
  noPhotoText: { ...type.heading, color: color.muted },
  info: { flex: 1, width: '100%', gap: space.md },
  email: { ...type.body, color: color.muted },
  status: { ...type.title, fontSize: 36, lineHeight: 40 },
  active: { color: color.good },
  pending: { color: color.warn },
  paid: { ...type.lead, color: color.ink },
  pay: { gap: space.sm },
  confirm: { gap: space.sm, borderWidth: 2, borderColor: color.ink, borderRadius: radius.md, padding: space.md },
  confirmText: { ...type.lead, color: color.ink },
});
