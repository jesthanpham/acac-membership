import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { findListEntry } from '@/data/imports';
import { ALREADY_PAID, isEmailConfirmed, markPaid, NAME_CHANGED, PAYMENT_CHANGED, PHOTO_CHANGED, voidMembership } from '@/data/memberships';
import { isPaid } from '@/domain/cardStatus';
import { formatYear } from '@/domain/membershipYear';
import { withTimeout } from '@/domain/timeout';
import { reportFailure } from '@/report/reportFailure';
import type { MembershipDoc } from '@/types';
import { Button } from '@/ui/form';
import { ConfirmSheet, Notice, SectionTitle } from '@/ui/kit';
import { color, space, type } from '@/ui/theme';
import { E_TRANSFER } from '@/ui/words';
import { formatMoment } from './formatDay';
import { MatchToPaidList, type EmailStatus } from './MatchToPaidList';
import { PhotoTile, type ShownPhoto } from './MemberPhotos';
import { LOAD_TIMEOUT_MS, type SectionProps } from './useMember';

type Method = 'cash' | 'etransfer';
/** How long a waiting photo may hold up a payment at the booth before the exec can go on without it. */
export const PHOTO_WAIT_MS = 4000;
const METHOD = { cash: 'cash', etransfer: E_TRANSFER, imported: 'imported list' } as const;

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
      write: () => voidMembership(uid, year, exec.uid, membership.paidAt),
      done: (now) => !isPaid(now.membership),
      failed: "Couldn't undo the payment.",
      known: { [PAYMENT_CHANGED]: 'Nothing was undone: another exec just changed this payment. Check it below before you undo it.' },
    });
    if (!res) return;
    if (!res.ok && !res.outdated) return setError(res.text);
    setAsking(false);
    onNote(res.ok ? { tone: 'success', text: 'Payment undone.' } : { tone: 'warn', text: res.text });
  };

  return (
    <>
      <View>
        <Text style={styles.main}>Paid: {METHOD[membership.method]}</Text>
        {by || day ? <Text style={styles.detail}>{['Recorded', by ? `by ${by}` : null, day ? `on ${day}` : null].filter(Boolean).join(' ')}</Text> : null}
      </View>
      {exec.undoAny || membership.markedBy === exec.uid ? (
        <Button label="Undo payment" variant="secondary" compact disabled={busy !== null} onPress={() => { setError(null); setAsking(true); }} />
      ) : (
        <Text style={styles.detail}>To undo this payment, ask an owner or the exec who recorded it.</Text>
      )}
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

/** Asks the server each time the member is loaded. Until it answers for this load, the status is "checking". */
function useEmailStatus(uid: string, member: Props['member']): EmailStatus {
  const [answer, setAnswer] = useState<{ uid: string; member: Props['member']; status: EmailStatus } | null>(null);
  useEffect(() => {
    let live = true;
    const answered = (status: EmailStatus) => live && setAnswer({ uid, member, status });
    withTimeout(isEmailConfirmed(uid), LOAD_TIMEOUT_MS, () => new Error('Checking the email took too long')).then(
      (confirmed) => answered(confirmed ? 'confirmed' : 'unconfirmed'),
      (e) => {
        if (!live) return;
        reportFailure('emailStatus', e);
        answered('failed');
      },
    );
    return () => {
      live = false;
    };
  }, [uid, member]);
  return answer?.uid === uid && answer.member === member ? answer.status : 'checking';
}

/** The notice for someone whose own email is on the paid list. Only a confirmed email shows the entry is theirs. */
function listedText(status: EmailStatus, email: string, year: string, undone: boolean): string {
  const on = `${email} is on the ${formatYear(year)} paid list`;
  // After an undo the server leaves the next payment to an exec, so confirming the email does nothing.
  if (status === 'confirmed') {
    return `${on}, so they have already paid. Don't take payment again. ${
      undone ? 'Use Match to paid list.' : 'Their card turns on when they next open it, or use Match to paid list now.'
    }`;
  }
  const lead = status === 'unconfirmed' ? 'Email not confirmed.' : "Couldn't check yet whether their email is confirmed.";
  const next = undone
    ? "If it is, don't take payment: check their ID and use Match to paid list."
    : "If it is, don't take payment: their card turns on once they confirm it, or check their ID and use Match to paid list.";
  return `${lead} ${on}, but it may not be theirs. ${next}`;
}

/** The same, short, ahead of the question about taking money. */
function listedQuestion(status: EmailStatus, email: string): string {
  if (status === 'confirmed') return `${email} is on the paid list, so they may have paid already. `;
  const lead = status === 'unconfirmed' ? 'Email not confirmed' : "Couldn't check yet whether their email is confirmed";
  return `${lead}: ${email} is on the paid list but may not be theirs. Check their ID before you take money. `;
}

function Unpaid(props: Props) {
  const { uid, member, membership, year, exec, busy, change, onNote, waiting } = props;
  const [method, setMethod] = useState<Method>('cash');
  const [asking, setAsking] = useState(false);
  /** Leave the waiting photo waiting. Fixed when the question is asked, so the answer matches it. */
  const [skipPhoto, setSkipPhoto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Marking paid approves the waiting photo in the same save, so the exec must have seen it, and it can't be their own.
  const pending = member.pendingPhotoPath ?? null;
  const own = pending !== null && uid === exec.uid;
  const unseen = pending !== null && waiting.phase !== 'ready';
  const photoFailed = pending !== null && waiting.phase === 'failed';
  // On booth Wi-Fi the photo can take half a minute to give up. The money doesn't wait for it.
  const loading = pending !== null && waiting.phase === 'loading';
  const [slowFor, setSlowFor] = useState<string | null>(null);
  useEffect(() => {
    if (!loading) return;
    const t = setTimeout(() => setSlowFor(pending), PHOTO_WAIT_MS);
    return () => clearTimeout(t);
  }, [loading, pending]);
  const photoSlow = loading && slowFor === pending;
  const blocked = busy !== null || own || (unseen && !photoFailed && !photoSlow);
  const undoneOn = dayOf(membership?.voidedAt);

  // Someone on the paid list who signed up with that email, but hasn't confirmed it, shows up here as not paid.
  // Anyone can sign up with someone else's email, so ask whether this one is confirmed.
  const emailStatus = useEmailStatus(uid, member);
  const [listed, setListed] = useState<string | null>(null);
  // Not after their list payment itself was undone: that frees the entry, and whoever undid it had a reason.
  const undone = membership?.method === 'imported';
  useEffect(() => {
    if (undone) return;
    let live = true;
    findListEntry(member.email, year).then(
      (entry) => live && setListed(entry ? member.email : null),
      () => {}, // no warning is the same as before; marking paid still refuses a second payment
    );
    return () => {
      live = false;
    };
  }, [member.email, year, undone]);
  const onList = !undone && listed === member.email;

  const ask = (m: Method) => {
    setError(null);
    setMethod(m);
    setSkipPhoto(unseen);
    setAsking(true);
  };

  const pay = async () => {
    if (unseen && !skipPhoto) return setError('Their photo changed. Wait for it to load and check it first.');
    onNote(null);
    setError(null);
    const res = await change({
      key: 'pay',
      write: () => markPaid(uid, method, exec.uid, pending, exec.name, { approvePhoto: !skipPhoto, expectedName: member.name }),
      done: (now) => isPaid(now.membership),
      failed: "Couldn't save the payment.",
      known: {
        [ALREADY_PAID]: `${member.name} is already marked paid.`,
        [NAME_CHANGED]: 'Nothing was saved: they just changed their name. Check that this is them, then mark them paid again.',
        [PHOTO_CHANGED]: 'Nothing was saved: they just sent a different photo. Check it, then mark them paid again.',
      },
    });
    if (!res) return;
    if (!res.ok && !res.outdated) return setError(res.text);
    setAsking(false);
    onNote(res.ok ? { tone: 'success', text: `Marked paid: ${METHOD[method]}.` } : { tone: 'warn', text: res.text });
  };

  const effect = pending
    ? skipPhoto
      ? 'Their new photo is not approved and stays waiting.'
      : 'It also approves the new photo below, so check that it is them.'
    : member.photoPath
      ? 'Their card turns active right away.'
      : "They have no photo, so their card won't be fully active until one is approved.";

  return (
    <>
      {membership ? <Text style={styles.detail}>An earlier payment was undone{undoneOn ? ` on ${undoneOn}` : ''}.</Text> : null}
      {onList ? <Notice tone="warn">{listedText(emailStatus, member.email, year, membership !== null)}</Notice> : null}
      {own ? (
        <Notice>Another exec has to mark you paid while your new photo is waiting.</Notice>
      ) : photoFailed ? (
        <Notice tone="warn">{"Their new photo didn't load, so you can't approve it with the payment. Load it again, or mark them paid without it."}</Notice>
      ) : photoSlow ? (
        <Notice tone="warn">Their new photo is still loading. Wait for it, or mark them paid without it and approve the photo later.</Notice>
      ) : null}
      <View style={styles.buttons}>
        <Button label="Mark paid: cash" disabled={blocked} onPress={() => ask('cash')} />
        <Button label={`Mark paid: ${E_TRANSFER}`} disabled={blocked} onPress={() => ask('etransfer')} />
      </View>
      <MatchToPaidList {...props} emailStatus={emailStatus} />
      <ConfirmSheet
        visible={asking}
        title={`Mark ${member.name} paid: ${METHOD[method]}?`}
        body={`${onList ? listedQuestion(emailStatus, member.email) : ''}This records a ${METHOD[method]} payment for ${formatYear(year)} under your name. ${effect}`}
        confirmLabel={skipPhoto ? 'Mark paid without approving the photo' : 'Mark paid'}
        busy={busy === 'pay'}
        error={error}
        onConfirm={() => void pay()}
        onCancel={() => setAsking(false)}
      >
        {pending && !skipPhoto ? (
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
