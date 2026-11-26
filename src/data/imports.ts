import {
  collection, doc, documentId, endAt, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, startAt, writeBatch,
} from 'firebase/firestore';
import { normalizeEmail } from '../domain/email';
import { membershipYear } from '../domain/membershipYear';
import type { ImportedMemberDoc } from '../types';
import { db } from '../firebase';

const BATCH_SIZE = 400;

/** Write rows to importedMembers/{email}, skipping emails that already have a doc. */
export async function importMembers(
  rows: { name: string; email: string }[],
  year: string,
): Promise<{ added: number; skipped: number }> {
  const existing = new Set((await getDocs(collection(db, 'importedMembers'))).docs.map((d) => d.id));
  const fresh = rows
    .map((r) => ({ name: r.name.trim(), email: normalizeEmail(r.email) }))
    .filter((r) => !existing.has(r.email));
  for (let i = 0; i < fresh.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    for (const r of fresh.slice(i, i + BATCH_SIZE)) {
      const data: ImportedMemberDoc = { name: r.name, email: r.email, year, claimedBy: null };
      batch.set(doc(db, 'importedMembers', r.email), data);
    }
    await batch.commit();
  }
  return { added: fresh.length, skipped: rows.length - fresh.length };
}

export type ImportRow = ImportedMemberDoc;

/**
 * Prefix search on the email (the doc id) for unclaimed entries of the current year.
 * Claimed/other-year entries are filtered client-side from a page of up to 50 matches.
 */
export async function searchImports(q: string): Promise<ImportRow[]> {
  const term = normalizeEmail(q);
  if (!term) return [];
  const year = membershipYear(new Date());
  const snap = await getDocs(
    query(collection(db, 'importedMembers'), orderBy(documentId()), startAt(term), endAt(term + ''), limit(50)),
  );
  return snap.docs
    .map((d) => d.data() as ImportRow)
    .filter((r) => r.claimedBy === null && r.year === year)
    .slice(0, 20);
}

/** Manually link an imported entry to a signed-up member: records the membership and claims the entry. */
export async function linkImport(email: string, uid: string, execUid: string): Promise<void> {
  const id = normalizeEmail(email);
  const year = membershipYear(new Date());
  await runTransaction(db, async (tx) => {
    const importRef = doc(db, 'importedMembers', id);
    const imp = await tx.get(importRef);
    if (!imp.exists()) throw new Error('Not on the imported list');
    const data = imp.data() as ImportedMemberDoc;
    if (data.claimedBy !== null) throw new Error('Already linked');
    if (data.year !== year) throw new Error('That list entry is for a different year');
    const memRef = doc(db, 'memberships', `${year}_${uid}`);
    if ((await tx.get(memRef)).exists()) throw new Error('Already paid for this year');
    tx.set(memRef, { uid, year, method: 'imported', markedBy: execUid, paidAt: serverTimestamp() });
    tx.update(importRef, { claimedBy: uid });
  });
}
