import { httpsCallable } from 'firebase/functions';
import {
  collection, doc, documentId, endAt, getDoc, getDocs, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, startAt,
  updateDoc, where, type Unsubscribe,
} from 'firebase/firestore';
import { membershipYear } from '../domain/membershipYear';
import type { PaymentRow } from '../domain/paymentsCsv';
import type { MembershipDoc, PaymentMethod, Role, UserDoc } from '../types';
import { db, functions } from '../firebase';

export type ClaimResult = {
  claimed: boolean;
  reason?: 'not-verified' | 'not-on-list' | 'already-claimed';
};

/** Server time in epoch ms, for the card's anti-screenshot clock. */
export async function fetchServerTime(): Promise<number> {
  const res = await httpsCallable<void, { now: number }>(functions, 'getServerTime')();
  return res.data.now;
}

/** Ask the server to activate the signed-in member from last year's imported paid list. */
export async function claimImport(): Promise<ClaimResult> {
  const res = await httpsCallable<void, ClaimResult>(functions, 'claimImportedMembership')();
  return res.data;
}

/**
 * Live list of the signed-in member's own memberships. Must be a query on uid: the rules deny a
 * getDoc of a membership that doesn't exist. An empty result served only from the local cache is
 * skipped, since it may just mean "offline", not "no membership".
 */
export function watchMyMemberships(uid: string, cb: (memberships: MembershipDoc[], fromCache: boolean) => void): Unsubscribe {
  const q = query(collection(db, 'memberships'), where('uid', '==', uid));
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      if (snap.empty && snap.metadata.fromCache) return;
      cb(snap.docs.map((d) => d.data() as MembershipDoc), snap.metadata.fromCache);
    },
    (e) => console.warn('watchMyMemberships failed', e),
  );
}

export type MemberRow = UserDoc & { uid: string };

export async function getUser(uid: string): Promise<UserDoc | null> {
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? (snap.data() as UserDoc) : null;
}

/** Exec read of memberships/{year}_{uid}; execs may read a doc that doesn't exist yet. */
export async function getMembership(uid: string, year: string): Promise<MembershipDoc | null> {
  const snap = await getDoc(doc(db, 'memberships', `${year}_${uid}`));
  return snap.exists() ? (snap.data() as MembershipDoc) : null;
}

const ownsPhoto = (uid: string, path: unknown): path is string => typeof path === 'string' && path.startsWith(`photos/${uid}/`);

/** Thrown when the member's pending photo is not the one the exec was looking at. */
export const PHOTO_CHANGED = 'Photo changed, check again';

/**
 * Record a cash/e-transfer payment for the current year and approve the pending photo the exec saw
 * (`expectedPendingPath`, null if they saw none), in one transaction. If the pending photo changed since
 * (say, a friend's selfie was submitted), nothing is written and it throws PHOTO_CHANGED so the exec
 * looks again. A pending path outside the member's folder is left alone. Callers must check first that
 * the year isn't already paid (the rules allow no membership updates).
 */
export async function markPaid(
  uid: string,
  method: 'cash' | 'etransfer',
  execUid: string,
  expectedPendingPath: string | null,
): Promise<void> {
  const year = membershipYear(new Date());
  const userRef = doc(db, 'users', uid);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(userRef);
    const pending = (snap.exists() ? snap.data().pendingPhotoPath : null) ?? null;
    if (pending !== expectedPendingPath) throw new Error(PHOTO_CHANGED);
    tx.set(doc(db, 'memberships', `${year}_${uid}`), {
      uid,
      year,
      method: method satisfies PaymentMethod,
      markedBy: execUid,
      paidAt: serverTimestamp(),
    });
    if (ownsPhoto(uid, pending)) tx.update(userRef, { photoPath: pending, pendingPhotoPath: null });
  });
}

/** Approve the pending photo the exec saw; throws PHOTO_CHANGED if a different one is pending now. */
export async function approvePhoto(uid: string, expectedPendingPath: string): Promise<void> {
  const userRef = doc(db, 'users', uid);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(userRef);
    const pending = snap.exists() ? snap.data().pendingPhotoPath : null;
    if (pending !== expectedPendingPath) throw new Error(PHOTO_CHANGED);
    if (!ownsPhoto(uid, pending)) throw new Error('Photo path does not belong to this member');
    tx.update(userRef, { photoPath: pending, pendingPhotoPath: null });
  });
}

export async function setRole(uid: string, role: Role): Promise<void> {
  await updateDoc(doc(db, 'users', uid), { role });
}

/** Prefix match on lowercased name or email, merged, sorted by name, max 20. */
export async function searchMembers(q: string): Promise<MemberRow[]> {
  const term = q.trim().toLowerCase();
  if (!term) return [];
  const prefix = (field: 'searchName' | 'email') =>
    getDocs(query(collection(db, 'users'), orderBy(field), startAt(term), endAt(term + '\uf8ff'), limit(20)));
  const [byName, byEmail] = await Promise.all([prefix('searchName'), prefix('email')]);
  const merged = new Map<string, MemberRow>();
  for (const d of [...byName.docs, ...byEmail.docs]) merged.set(d.id, { ...(d.data() as UserDoc), uid: d.id });
  return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 20);
}

/** Members with a photo waiting for approval. */
export async function listPhotosWaiting(): Promise<MemberRow[]> {
  const snap = await getDocs(query(collection(db, 'users'), where('pendingPhotoPath', '!=', null), limit(50)));
  return snap.docs.map((d) => ({ ...(d.data() as UserDoc), uid: d.id })).sort((a, b) => a.name.localeCompare(b.name));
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

/**
 * Every membership of one year as rows for the treasurer, oldest payment first. Names and emails come from
 * users/{uid} (the exec's own name for "recorded by"). A member or exec with no user doc stays in the list,
 * named "(no user record)" with the uid in the note, so the payment is never dropped from the books. Reads at
 * most PAYMENT_EXPORT_LIMIT + 1 memberships and one query per 30 people. Needs an exec; the rules already allow it.
 */
export async function listPayments(year: string): Promise<PaymentList> {
  const snap = await getDocs(query(collection(db, 'memberships'), where('year', '==', year), limit(PAYMENT_EXPORT_LIMIT + 1)));
  const truncated = snap.docs.length > PAYMENT_EXPORT_LIMIT;
  const memberships = snap.docs.slice(0, PAYMENT_EXPORT_LIMIT).map((d) => d.data() as MembershipDoc);

  const uids = [...new Set(memberships.flatMap((m) => [m.uid, m.markedBy].filter((u): u is string => typeof u === 'string' && u !== '')))];
  const chunks: string[][] = [];
  for (let i = 0; i < uids.length; i += USER_CHUNK) chunks.push(uids.slice(i, i + USER_CHUNK));
  const found = await Promise.all(chunks.map((c) => getDocs(query(collection(db, 'users'), where(documentId(), 'in', c)))));
  const users = new Map<string, UserDoc>();
  for (const s of found) for (const d of s.docs) users.set(d.id, d.data() as UserDoc);

  const rows = memberships.map((m) => {
    const notes: string[] = [];
    const member = users.get(m.uid);
    if (!member) notes.push(`No user record for member ${m.uid}`);
    let recordedBy: string | null = null;
    if (m.markedBy) {
      const exec = users.get(m.markedBy);
      recordedBy = exec?.name ?? NO_USER;
      if (!exec) notes.push(`No user record for exec ${m.markedBy}`);
    }
    const paidAt = m.paidAt && typeof m.paidAt.toDate === 'function' ? m.paidAt.toDate() : null;
    return {
      name: member?.name ?? NO_USER,
      email: member?.email ?? '',
      method: m.method,
      paidAt,
      recordedBy,
      year: m.year,
      note: notes.join('; '),
    } satisfies PaymentRow;
  });
  rows.sort((a, b) => (a.paidAt?.getTime() ?? 0) - (b.paidAt?.getTime() ?? 0) || a.name.localeCompare(b.name));
  return { rows, truncated };
}
