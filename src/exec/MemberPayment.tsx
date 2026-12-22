import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ALREADY_PAID, markPaid, PHOTO_CHANGED, voidMembership } from '@/data/memberships';
import { isPaid } from '@/domain/cardStatus';
import { formatYear } from '@/domain/membershipYear';
import type { MembershipDoc } from '@/types';
import { Button } from '@/ui/form';
import { ConfirmSheet, Notice, SectionTitle } from '@/ui/kit';
import { color, space, type } from '@/ui/theme';
import { formatMoment } from './formatDay';
import { MatchToPaidList } from './MatchToPaidList';
import { PhotoTile, type ShownPhoto } from './MemberPhotos';
import type { SectionProps } from './useMember';

type Method = 'cash' | 'etransfer';
const METHOD = { cash: 'cash', etransfer: 'e-transfer', imported: 'imported list' } as const;

const dayOf = (at: MembershipDoc['paidAt'] | null | undefined) => (typeof at?.toDate === 'function' ? formatMoment(at.toDate()) : null);

type Props = SectionProps & { membership: MembershipDoc | null; year: string; waiting: ShownPhoto };

export function MemberPayment(props: Props) {
  return (
    <View style={styles.section}>
      <SectionTitle>{`Payment for ${formatYear(props.year)}`}</SectionTitle>
      {props.membership && isPaid(props.membership) ? <Paid {...props} membership={props.membership} /> : <Unpaid {...props} />}
    </View>
  );
}

function Paid({ uid, member, membership, year, exec, busy, change, onNote }: Props & { membership: MembershipDoc }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const day = dayOf(membership.paidAt);
  const by = membership.markedByName;

  const undo = async () => {
    onNote(null);
    setError(null);
    const res = await change({
      key: 'undo',
      write: () => voidMembership(uid, year, exec.uid),
      done: (now) => !isPaid(now.membership),
      failed: "Couldn't undo the payment.",
    });
    if (!res) return;
    if (!res.ok) return setError(res.text);
    setAsking(false);
    onNote({ tone: 'success', text: 'Payment undone.' });
  };

  return (
    <>
      <View>
        <Text style={styles.main}>Paid: {METHOD[membership.method]}</Text>
        {by || day ? <Text style={styles.detail}>{['Recorded', by ? `by ${by}` : null, day ? `on ${day}` : null].filter(Boolean).join(' ')}</Text> : null}
      </View>
      <Button label="Undo payment" variant="secondary" compact disabled={busy !== null} onPress={() => { setError(null); setAsking(true); }} />
      <ConfirmSheet
        visible={asking}
        title={`Undo ${member.name}'s payment?`}
        body={`Their ${formatYear(year)} card stops being active right away. The payment stays in the export, marked as voided with your name.`}
        confirmLabel="Undo payment"
        cancelLabel="Keep payment"
        destructive
        busy={busy === 'undo'}
        error={error}
        onConfirm={() => void undo()}
        onCancel={() => setAsking(false)}
      />
    </>
  );
}

function Unpaid(props: Props) {
  const { uid, member, membership, year, exec, busy, change, onNote, waiting } = props;
  const [method, setMethod] = useState<Method>('cash');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Marking paid approves the waiting photo in the same save, so the exec must have seen it, and it can't be their own.
  const pending = member.pendingPhotoPath ?? null;
  const own = pending !== null && uid === exec.uid;
  const unseen = pending !== null && waiting.phase !== 'ready';
  const undoneOn = dayOf(membership?.voidedAt);

  const ask = (m: Method) => {
    setError(null);
    setMethod(m);
    setAsking(true);
  };

  const pay = async () => {
    if (unseen) return setError('Their photo changed. Wait for it to load and check it first.');
    onNote(null);
    setError(null);
    const res = await change({
      key: 'pay',
      write: () => markPaid(uid, method, exec.uid, pending, exec.name),
      done: (now) => isPaid(now.membership),
      failed: "Couldn't save the payment.",
      known: {
        [ALREADY_PAID]: `${member.name} is already marked paid.`,
        [PHOTO_CHANGED]: 'Nothing was saved: they just sent a different photo. Check it, then mark them paid again.',
      },
    });
    if (!res) return;
    if (!res.ok && !res.outdated) return setError(res.text);
    setAsking(false);
    onNote(res.ok ? { tone: 'success', text: `Marked paid: ${METHOD[method]}.` } : { tone: 'warn', text: res.text });
  };

  const effect = pending
    ? 'It also approves the new photo below, so check that it is them.'
    : member.photoPath
      ? 'Their card turns active right away.'
      : "They have no photo, so their card won't be fully active until one is approved.";

  return (
    <>
      {membership ? <Text style={styles.detail}>An earlier payment was undone{undoneOn ? ` on ${undoneOn}` : ''}.</Text> : null}
      {own ? (
        <Notice>Another exec has to mark you paid while your new photo is waiting.</Notice>
      ) : unseen && waiting.phase === 'failed' ? (
        <Notice tone="warn">Marking them paid also approves their new photo, so it has to load first. Load it again or reject it.</Notice>
      ) : null}
      <View style={styles.buttons}>
        <Button label="Mark paid: cash" disabled={busy !== null || own || unseen} onPress={() => ask('cash')} />
        <Button label="Mark paid: e-transfer" disabled={busy !== null || own || unseen} onPress={() => ask('etransfer')} />
      </View>
      <MatchToPaidList {...props} />
      <ConfirmSheet
        visible={asking}
        title={`Mark ${member.name} paid: ${METHOD[method]}?`}
        body={`This records a ${METHOD[method]} payment for ${formatYear(year)} under your name. ${effect}`}
        confirmLabel="Mark paid"
        busy={busy === 'pay'}
        error={error}
        onConfirm={() => void pay()}
        onCancel={() => setAsking(false)}
      >
        {pending ? (
          <View style={styles.preview}>
            <PhotoTile label={`Photo this approves for ${member.name}`} photo={waiting} />
          </View>
        ) : null}
      </ConfirmSheet>
    </>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.md },
  buttons: { gap: space.sm },
  main: { ...type.lead, color: color.ink },
  detail: { ...type.body, color: color.muted },
  preview: { width: 160, alignSelf: 'center', marginTop: space.sm },
});
