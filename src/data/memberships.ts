import { httpsCallable } from 'firebase/functions';
import {
  collection, doc, documentId, getDoc, getDocsFromServer, limit, onSnapshot, orderBy, query, serverTimestamp, startAfter, where,
  type Transaction, type Unsubscribe,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { isPaid } from '../domain/cardStatus';
import { isYearLabel, membershipYear } from '../domain/membershipYear';
import type { PaymentRow } from '../domain/paymentsCsv';
import { needServerTime, serverDate } from '../domain/serverClock';
import type { ImportedMemberDoc, MemberCounterDoc, MembershipDoc, PaymentMethod, Role, UndonePayment, UserDoc } from '../types';
import { db, functions } from '../firebase';
import { reportFailure } from '../report/reportFailure';
import { keepListening } from './keepListening';
import { saveNow } from './saving';

export type ClaimResult = {
  claimed: boolean;
  reason?: 'not-verified' | 'not-on-list' | 'already-claimed';
};

/** Server time in epoch ms, for the card's anti-screenshot clock. */
export async function fetchServerTime(): Promise<number> {
  const res = await httpsCallable<void, { now: number }>(functions, 'getServerTime')();
  return res.data.now;
}

/**
 * Wait until the server's date is known. A payment saved by a device with the wrong date would land in the wrong
 * year. Throws NO_SERVER_TIME.
 */
export const requireServerTime = (): Promise<void> => needServerTime(fetchServerTime);

/** Ask the server to activate the signed-in member from last year's imported paid list. */
export async function claimImport(): Promise<ClaimResult> {
  const res = await httpsCallable<void, ClaimResult>(functions, 'claimImportedMembership')();
  return res.data;
}

/** Exec only: whether this account has confirmed the email on its profile, which is the one the paid list is matched by. */
export async function isEmailConfirmed(uid: string): Promise<boolean> {
  const res = await httpsCallable<{ uid: string }, { confirmed: boolean }>(functions, 'isEmailConfirmed')({ uid });
  return res.data.confirmed === true;
}

export type LiveStatus = 'loading' | 'ready' | 'error';

/**
 * Live list of the signed-in member's own memberships, undone ones included. Must be a query on uid: the rules
 * deny a getDoc of a membership that doesn't exist. An empty result served only from the local cache is
 * skipped, since it may just mean "offline", not "no membership". After an error it reports 'error' to
 * `onStatus` and keeps trying.
 */
export function watchMyMemberships(
  uid: string,
  cb: (memberships: MembershipDoc[], fromCache: boolean) => void,
  onStatus?: (status: LiveStatus) => void,
): Unsubscribe {
  const q = query(collection(db, 'memberships'), where('uid', '==', uid));
  return keepListening((ok, fail) =>
    onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        ok();
        if (snap.empty && snap.metadata.fromCache) return;
        cb(snap.docs.map((d) => d.data() as MembershipDoc), snap.metadata.fromCache);
        onStatus?.('ready');
      },
      (e) => {
        reportFailure('myMemberships', e);
        onStatus?.('error');
        fail();
      },
    ),
  );
}

export type MyMemberships = {
  /** Null until the first answer. Kept while status is 'error'. */
  memberships: MembershipDoc[] | null;
  fromCache: boolean;
  status: LiveStatus;
};

/** watchMyMemberships as a hook. */
export function useMyMemberships(uid: string | null): MyMemberships {
  const empty: MyMemberships = { memberships: null, fromCache: true, status: 'loading' };
  const [state, setState] = useState<MyMemberships & { uid: string | null }>({ ...empty, uid });
  useEffect(() => {
    if (!uid) return;
    const change = (part: Partial<MyMemberships>) =>
      setState((s) => ({ ...(s.uid === uid ? s : { memberships: null, fromCache: true, status: 'loading' }), ...part, uid }));
    return watchMyMemberships(
      uid,
      (memberships, fromCache) => change({ memberships, fromCache }),
      (status) => change({ status }),
    );
  }, [uid]);
  if (state.uid !== uid) return empty;
  return { memberships: state.memberships, fromCache: state.fromCache, status: state.status };
}

export type MemberRow = UserDoc & { uid: string };

export async function getUser(uid: string): Promise<UserDoc | null> {
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? (snap.data() as UserDoc) : null;
}

/** Exec read of memberships/{year}_{uid}; execs may read a doc that doesn't exist yet. Check isPaid: it may be undone. */
export async function getMembership(uid: string, year: string): Promise<MembershipDoc | null> {
  const snap = await getDoc(doc(db, 'memberships', `${year}_${uid}`));
  return snap.exists() ? (snap.data() as MembershipDoc) : null;
}

/** A timestamp as epoch ms; null if there is none or the server has not set it yet. */
const momentOf = (t: unknown): number | null => {
  const at = t as { toDate?: () => Date } | null | undefined;
  return typeof at?.toDate === 'function' ? at.toDate().getTime() : null;
};

const ownsPhoto = (uid: string, path: unknown): path is string => typeof path === 'string' && path.startsWith(`photos/${uid}/`);

/** Thrown when the member's pending photo is not the one the exec was looking at. */
export const PHOTO_CHANGED = 'Photo changed, check again';

/** Thrown when the member's name is not the one the exec was looking at. */
export const NAME_CHANGED = 'Name changed, check again';

export const ALREADY_PAID = 'Already paid for this year';
export const UNKNOWN_MEMBER = 'Unknown member';
export const NO_PAYMENT = 'There is no payment to undo';
/** Thrown when the payment is not the one the exec was looking at, e.g. another exec has replaced it since. */
export const PAYMENT_CHANGED = 'Payment changed, check again';

/** The undone payments to keep on record when a new one replaces `m`. The rules check this against the old doc. */
function undonePayments(m: MembershipDoc): UndonePayment[] {
  return [
    ...(m.previous ?? []),
    {
      method: m.method,
      markedBy: m.markedBy ?? null,
      markedByName: m.markedByName ?? null,
      paidAt: m.paidAt,
      voidedAt: m.voidedAt ?? null,
      voidedBy: m.voidedBy ?? null,
      idChecked: m.idChecked ?? null,
      carriedOver: m.carriedOver ?? null,
    },
  ];
}

/**
 * Write a payment inside a transaction that has already read the current doc. `undone` is that doc if its payment
 * was undone, null if there is none; the caller must have ruled out a payment that still counts.
 */
export function setPayment(
  tx: Transaction,
  p: {
    uid: string;
    year: string;
    method: PaymentMethod;
    markedBy: string;
    markedByName?: string | null;
    /** For method "imported" only, which needs one of the two. */
    idChecked?: true;
    carriedOver?: true;
  },
  undone: MembershipDoc | null,
): void {
  tx.set(doc(db, 'memberships', `${p.year}_${p.uid}`), {
    uid: p.uid,
    year: p.year,
    method: p.method,
    markedBy: p.markedBy,
    markedByName: p.markedByName?.trim() || null,
    paidAt: serverTimestamp(),
    voidedAt: null,
    voidedBy: null,
    ...(p.idChecked ? { idChecked: true } : {}),
    ...(p.carriedOver ? { carriedOver: true } : {}),
    ...(undone ? { previous: undonePayments(undone) } : {}),
  });
}

/** A failed write to redo because someone else took the member number first. */
const NUMBER_TRIES = 5;

/**
 * saveNow for a write that may give out a member number. When two execs do that at once, the rules can refuse the
 * second one, whose number is taken by then, and Firestore does not redo a refused transaction by itself.
 */
export async function saveWithNumber<T>(write: (tx: Transaction) => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    let numbered = false;
    try {
      return await saveNow(async (tx) => {
        numbered = false;
        const result = await write(tx);
        numbered = true; // got as far as the save itself
        return result;
      });
    } catch (e) {
      if (!numbered || tries >= NUMBER_TRIES || (e as { code?: string } | null)?.code !== 'permission-denied') throw e;
    }
  }
}

const memberCounter = () => doc(db, 'counters', 'members');

/** The number to give this member, or null if they have one. Reads, so call it before the transaction's first write. */
export async function nextMemberNo(tx: Transaction, user: Pick<UserDoc, 'memberNo'>): Promise<number | null> {
  if ((user.memberNo ?? null) !== null) return null;
  const snap = await tx.get(memberCounter());
  return snap.exists() ? (snap.data() as MemberCounterDoc).next : 1;
}

/** Update users/{uid} with `change` and, unless it is null, the number from nextMemberNo. */
export function updateMember(tx: Transaction, uid: string, memberNo: number | null, change: Partial<UserDoc> = {}): void {
  const fields = memberNo === null ? change : { ...change, memberNo };
  if (Object.keys(fields).length > 0) tx.update(doc(db, 'users', uid), fields);
  if (memberNo !== null) tx.set(memberCounter(), { next: memberNo + 1, lastUid: uid } satisfies MemberCounterDoc);
}

const checkName = (user: Pick<UserDoc, 'name'>, expected: string | undefined) => {
  if (expected !== undefined && user.name !== expected) throw new Error(NAME_CHANGED);
};

/**
 * Record a cash/e-transfer payment for the current year and approve the pending photo the exec saw
 * (`expectedPendingPath`, null if they saw none), in one transaction. If the pending photo changed since
 * (say, a friend's selfie was submitted), nothing is written and it throws PHOTO_CHANGED so the exec
 * looks again. A pending path outside the member's folder is left alone. A member's first payment also gives them their
 * member number. A payment that was undone is replaced and
 * kept under `previous`; throws ALREADY_PAID over one that still counts. `execName` is kept with the payment for the
 * export.
 *
 * `approvePhoto: false` leaves the waiting photo waiting, whichever one it is. `expectedName` is the name the exec
 * saw; throws NAME_CHANGED if it is different now. Throws NO_SERVER_TIME if the date can't be confirmed.
 */
export async function markPaid(
  uid: string,
  method: 'cash' | 'etransfer',
  execUid: string,
  expectedPendingPath: string | null,
  execName?: string | null,
  opts: { approvePhoto?: boolean; expectedName?: string } = {},
): Promise<void> {
  await requireServerTime();
  const year = membershipYear(serverDate());
  const userRef = doc(db, 'users', uid);
  await saveWithNumber(async (tx) => {
    const [user, snap] = await Promise.all([tx.get(userRef), tx.get(doc(db, 'memberships', `${year}_${uid}`))]);
    if (!user.exists()) throw new Error(UNKNOWN_MEMBER);
    const current = snap.exists() ? (snap.data() as MembershipDoc) : null;
    if (isPaid(current)) throw new Error(ALREADY_PAID);
    checkName(user.data() as UserDoc, opts.expectedName);
    const approve = opts.approvePhoto ?? true;
    const pending = user.data().pendingPhotoPath ?? null;
    if (approve && pending !== expectedPendingPath) throw new Error(PHOTO_CHANGED);
    const memberNo = await nextMemberNo(tx, user.data() as UserDoc);
    setPayment(tx, { uid, year, method, markedBy: execUid, markedByName: execName }, current);
    updateMember(tx, uid, memberNo, approve && ownsPhoto(uid, pending) ? { photoPath: pending, pendingPhotoPath: null } : {});
  });
}

/**
 * Undo a payment. The record stays, marked with who undid it. The member's entry on that year's imported list is
 * freed, so it can be matched to the right person. Does nothing if the payment is already undone.
 *
 * `seenPaidAt` is the `paidAt` of the payment the exec saw; throws PAYMENT_CHANGED if the one that counts now is a
 * different payment.
 */
export async function voidMembership(uid: string, year: string, execUid: string, seenPaidAt?: MembershipDoc['paidAt'] | null): Promise<void> {
  await requireServerTime();
  const ref = doc(db, 'memberships', `${year}_${uid}`);
  await saveNow(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error(NO_PAYMENT);
    if (!isPaid(snap.data() as MembershipDoc)) return;
    const seen = momentOf(seenPaidAt);
    if (seen !== null && seen !== momentOf((snap.data() as MembershipDoc).paidAt)) throw new Error(PAYMENT_CHANGED);
    // Cash payers can hold an entry too: it is marked as theirs when they open the app. A transaction can't run a
    // query, so find the entries first and then read each one inside it.
    const held = await getDocsFromServer(
      query(collection(db, 'importedMembers'), where('year', '==', year), where('claimedBy', '==', uid)),
    );
    const entries = await Promise.all(held.docs.map((d) => tx.get(doc(db, 'importedMembers', d.id))));
    tx.update(ref, { voidedAt: serverTimestamp(), voidedBy: execUid });
    for (const e of entries) {
      const entry = e.exists() ? (e.data() as ImportedMemberDoc) : null;
      if (entry?.year === year && entry.claimedBy === uid) tx.update(e.ref, { claimedBy: null, importedBy: execUid });
    }
  });
}

/**
 * Approve the pending photo the exec saw; throws PHOTO_CHANGED if a different one is pending now, or NAME_CHANGED if
 * the name is no longer `expectedName`.
 */
export async function approvePhoto(uid: string, expectedPendingPath: string, expectedName?: string): Promise<void> {
  const userRef = doc(db, 'users', uid);
  await saveNow(async (tx) => {
    const snap = await tx.get(userRef);
    const pending = snap.exists() ? snap.data().pendingPhotoPath : null;
    if (pending !== expectedPendingPath) throw new Error(PHOTO_CHANGED);
    checkName(snap.data() as UserDoc, expectedName);
    if (!ownsPhoto(uid, pending)) throw new Error('Photo path does not belong to this member');
    tx.update(userRef, { photoPath: pending, pendingPhotoPath: null });
  });
}

export async function setRole(uid: string, role: Role): Promise<void> {
  await saveNow((tx) => void tx.update(doc(db, 'users', uid), { role }));
}

// These lists read from the server: getDocs falls back to the local cache when offline, and an empty or partial
// list would look like the real one.
async function allUsers(): Promise<MemberRow[]> {
  const snap = await getDocsFromServer(collection(db, 'users'));
  return snap.docs.map((d) => ({ ...(d.data() as UserDoc), uid: d.id }));
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

export type MemberListRow = MemberRow & {
  /** Has a payment that counts for the year asked about. */
  paid: boolean;
};

/** Everyone with an account, sorted by name, and whether they paid for `year`. Filter it with filterMembers. */
export async function listMembers(year: string): Promise<MemberListRow[]> {
  const [users, memberships] = await Promise.all([
    allUsers(),
    getDocsFromServer(query(collection(db, 'memberships'), where('year', '==', year))),
  ]);
  const paid = new Set(memberships.docs.map((d) => d.data() as MembershipDoc).filter(isPaid).map((m) => m.uid));
  return users.map((u) => ({ ...u, paid: paid.has(u.uid) })).sort(byName);
}

/** Most memberships one export reads. A club of a few hundred is far under it; hitting it means something is wrong. */
export const PAYMENT_EXPORT_LIMIT = 2000;
/** Firestore's `in` filter takes at most 30 values. */
const USER_CHUNK = 30;
const NO_USER = '(no user record)';

export type PaymentList = {
  rows: PaymentRow[];
  /** More than PAYMENT_EXPORT_LIMIT memberships exist for the year; rows holds only the first ones. */
  truncated: boolean;
};

type StoredImport = ImportedMemberDoc & { previousYears?: Record<string, Pick<ImportedMemberDoc, 'name' | 'claimedBy'>> };

async function allImports(): Promise<StoredImport[]> {
  return (await getDocsFromServer(collection(db, 'importedMembers'))).docs.map((d) => d.data() as StoredImport);
}

const toDate = (t: unknown): Date | null => {
  const at = t as { toDate?: () => Date } | null | undefined;
  return typeof at?.toDate === 'function' ? at.toDate() : null;
};

/**
 * Every payment of one year as rows for the treasurer, oldest first: undone ones marked as voided, also when a new
 * payment replaced them, then the people
 * on that year's imported list who have not signed up. Names and emails come from users/{uid}. A member with no
 * user doc stays in the list, named "(no user record)" with the uid in the note, so the payment is never dropped
 * from the books. The exec's name is the one stored with the payment, or their current one on older payments.
 */
export async function listPayments(year: string): Promise<PaymentList> {
  const [snap, imports] = await Promise.all([
    getDocsFromServer(query(collection(db, 'memberships'), where('year', '==', year), limit(PAYMENT_EXPORT_LIMIT + 1))),
    allImports(),
  ]);
  const truncated = snap.docs.length > PAYMENT_EXPORT_LIMIT;
  const memberships = snap.docs
    .slice(0, PAYMENT_EXPORT_LIMIT)
    .map((d) => d.data() as MembershipDoc)
    .flatMap((m) => [m, ...(m.previous ?? []).map((p): MembershipDoc => ({ uid: m.uid, year: m.year, ...p }))]);

  const wanted = memberships.flatMap((m) => [m.uid, m.markedByName ? null : m.markedBy, m.voidedBy]);
  const uids = [...new Set(wanted.filter((u): u is string => typeof u === 'string' && u !== ''))];
  const chunks: string[][] = [];
  for (let i = 0; i < uids.length; i += USER_CHUNK) chunks.push(uids.slice(i, i + USER_CHUNK));
  const found = await Promise.all(chunks.map((c) => getDocsFromServer(query(collection(db, 'users'), where(documentId(), 'in', c)))));
  const users = new Map<string, UserDoc>();
  for (const s of found) for (const d of s.docs) users.set(d.id, d.data() as UserDoc);

  const rows = memberships.map((m) => {
    const notes: string[] = [];
    const member = users.get(m.uid);
    if (!member) notes.push(`No user record for member ${m.uid}`);
    let recordedBy = m.markedByName || null;
    if (!recordedBy && m.markedBy) {
      const exec = users.get(m.markedBy);
      recordedBy = exec?.name ?? NO_USER;
      if (!exec) notes.push(`No user record for exec ${m.markedBy}`);
    }
    return {
      name: member?.name ?? NO_USER,
      email: member?.email ?? '',
      method: m.method,
      paidAt: toDate(m.paidAt),
      recordedBy,
      year: m.year,
      memberNo: member?.memberNo ?? null,
      note: notes.join('; '),
      voided: isPaid(m) ? null : { at: toDate(m.voidedAt), by: m.voidedBy ? (users.get(m.voidedBy)?.name ?? m.voidedBy) : null },
    } satisfies PaymentRow;
  });
  rows.sort((a, b) => (a.paidAt?.getTime() ?? 0) - (b.paidAt?.getTime() ?? 0) || byName(a, b));

  // Someone who paid at a table before claiming their imported entry is already in the list above. So is someone
  // whose payment was undone, which frees their entry: they did sign up.
  const listed = new Set(rows.map((r) => r.email));
  const unclaimed = imports.flatMap((i): PaymentRow[] => {
    const entry = i.year === year ? i : i.previousYears?.[year];
    if (!entry || (entry.claimedBy ?? null) !== null || listed.has(i.email)) return [];
    return [{ name: entry.name, email: i.email, method: 'imported', paidAt: null, recordedBy: null, year, note: '', notSignedUp: true }];
  });
  return { rows: [...rows, ...unclaimed.sort(byName)], truncated };
}

/** Years with at least one payment or imported person, newest first. */
export async function listPaymentYears(): Promise<string[]> {
  const imports = await allImports();
  const years = new Set(imports.flatMap((i) => [i.year, ...Object.keys(i.previousYears ?? {})]));
  // Jump from one year to the next, reading one membership of each instead of all of them.
  for (let last: string | null = null; ; ) {
    const col = collection(db, 'memberships');
    const snap: { docs: { data: () => unknown }[] } = await getDocsFromServer(
      last === null ? query(col, orderBy('year'), limit(1)) : query(col, orderBy('year'), startAfter(last), limit(1)),
    );
    if (snap.docs.length === 0) break;
    last = (snap.docs[0].data() as MembershipDoc).year;
    years.add(last);
  }
  return [...years].filter(isYearLabel).sort().reverse();
}
