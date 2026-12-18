import {
  collection, doc, documentId, endAt, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, startAt,
} from 'firebase/firestore';
import { normalizeEmail } from '../domain/email';
import { membershipYear } from '../domain/membershipYear';
import type { ImportedMemberDoc } from '../types';
import { db } from '../firebase';

/** Entries per transaction: each one is a read and a write, and a retry repeats the whole group. */
const CHUNK_SIZE = 100;

/** What an entry said in an earlier year: who paid, and which account used it (null if nobody signed up). */
type PreviousYear = Pick<ImportedMemberDoc, 'name' | 'claimedBy'>;
/** previousYears is only on renewed entries, keyed by year ("2026-27"). Claiming ignores it. */
type StoredImport = ImportedMemberDoc & { previousYears?: Record<string, PreviousYear> };

export type ImportResult = { added: number; renewed: number; skipped: number };

/** True only for a well-formed earlier year; an entry with an unreadable year is left alone. */
function isOlderYear(entryYear: unknown, year: string): boolean {
  return typeof entryYear === 'string' && /^\d{4}-\d{2}$/.test(entryYear) && Number(entryYear.slice(0, 4)) < Number(year.slice(0, 4));
}

/**
 * Write rows to importedMembers/{email}. New emails are added. An entry from an older year is renewed: it
 * gets this year and claimedBy null so the member can claim it again, and its old name and claimedBy move to
 * previousYears (the only record of who paid but never signed up, and of which account a listed email was
 * linked to). Entries of the same or a newer year are never touched.
 *
 * Each group is re-read in its own transaction, so a claim or another exec's import is never overwritten. If
 * a later group fails, the earlier ones stay written and running the import again skips them.
 */
export async function importMembers(rows: { name: string; email: string }[], year: string): Promise<ImportResult> {
  const current = new Map((await getDocs(collection(db, 'importedMembers'))).docs.map((d) => [d.id, d.data().year as unknown]));
  const todo = new Map<string, string>(); // email -> name; the first row wins
  for (const r of rows) {
    const email = normalizeEmail(r.email);
    if (todo.has(email) || (current.has(email) && !isOlderYear(current.get(email), year))) continue;
    todo.set(email, r.name.trim());
  }

  const entries = [...todo];
  let added = 0;
  let renewed = 0;
  for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
    const chunk = entries.slice(i, i + CHUNK_SIZE);
    // Counted inside and returned, because a transaction may run more than once.
    const done = await runTransaction(db, async (tx) => {
      const refs = chunk.map(([email]) => doc(db, 'importedMembers', email));
      const snaps = await Promise.all(refs.map((ref) => tx.get(ref)));
      const count = { added: 0, renewed: 0 };
      chunk.forEach(([email, name], k) => {
        const fresh: ImportedMemberDoc = { name, email, year, claimedBy: null };
        const snap = snaps[k];
        if (!snap.exists()) {
          tx.set(refs[k], fresh);
          count.added++;
          return;
        }
        const old = snap.data() as StoredImport;
        if (!isOlderYear(old.year, year)) return;
        const previousYears = {
          ...old.previousYears,
          [old.year]: { name: old.name ?? '', claimedBy: old.claimedBy ?? null },
        };
        tx.set(refs[k], { ...fresh, previousYears } satisfies StoredImport);
        count.renewed++;
      });
      return count;
    });
    added += done.added;
    renewed += done.renewed;
  }
  return { added, renewed, skipped: rows.length - added - renewed };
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
