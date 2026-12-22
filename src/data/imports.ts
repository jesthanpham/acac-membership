import { collection, doc, getDocsFromServer, query, runTransaction, where, type DocumentSnapshot } from 'firebase/firestore';
import { isPaid } from '../domain/cardStatus';
import { isEmail, normalizeEmail } from '../domain/email';
import { filterMembers } from '../domain/memberSearch';
import { isYearLabel, membershipYear, shiftYear } from '../domain/membershipYear';
import { serverDate } from '../domain/serverClock';
import { withTimeout } from '../domain/timeout';
import type { ImportedMemberDoc, MembershipDoc, UserDoc } from '../types';
import { auth, db } from '../firebase';
import { ALREADY_PAID, setPayment } from './memberships';
import { SaveTimeoutError, saveNow } from './saving';

/** Entries per transaction: each one is a read and a write, and a retry repeats the whole group. */
const CHUNK_SIZE = 100;
/** A group is far more work than one ordinary save. */
const CHUNK_TIMEOUT_MS = 30_000;
const SEARCH_LIMIT = 20;
/** The rules refuse a longer name, and with it the whole group. */
const MAX_NAME = 200;

/** What an entry said in an earlier year: who paid, and which account used it (null if nobody signed up). */
type PreviousYear = Pick<ImportedMemberDoc, 'name' | 'claimedBy'>;
/** previousYears is only on renewed entries, keyed by year ("2026-27"). Claiming ignores it. */
type StoredImport = ImportedMemberDoc & { previousYears?: Record<string, PreviousYear> };

export type MemberToImport = { name: string; email: string };
export type ImportResult = { added: number; renewed: number; skipped: number };

/** One group of the list. It is saved whole or not at all. */
export type ImportChunk = {
  /** New on the list. */
  imported: number;
  /** On an earlier year's list, now on this one. */
  renewed: number;
  /** Renewed ones activated straight away, because an exec had matched them to an account last year. */
  linked: number;
  failed: MemberToImport[];
  /** Why `failed` failed, ready to show. Null if nothing did. */
  reason: string | null;
};
export type ImportReport = {
  year: string;
  imported: number;
  renewed: number;
  linked: number;
  /** Already on this year's list, or in the list twice. */
  skipped: number;
  failed: MemberToImport[];
  chunks: ImportChunk[];
};

/** True only for a well-formed earlier year; an entry with an unreadable year is left alone. */
function isOlderYear(entryYear: unknown, year: string): entryYear is string {
  return typeof entryYear === 'string' && /^\d{4}-\d{2}$/.test(entryYear) && Number(entryYear.slice(0, 4)) < Number(year.slice(0, 4));
}

/** The rules only take a payment whose year starts this calendar year or last. */
function canRecordPayment(year: string): boolean {
  const now = serverDate().getUTCFullYear();
  const start = Number(year.slice(0, 4));
  return start === now || start === now - 1;
}

const codeOf = (e: unknown) => (e as { code?: string } | null)?.code;
/** The rest of the list would fail the same way. */
const isHopeless = (e: unknown) => e instanceof SaveTimeoutError || codeOf(e) === 'unavailable' || codeOf(e) === 'permission-denied';

function reasonFor(e: unknown): string {
  if (codeOf(e) === 'permission-denied') return 'You do not have permission to import.';
  if (isHopeless(e)) return 'No connection.';
  return 'The server refused them.';
}

type ImportOptions = {
  execUid: string;
  execName?: string | null;
  /** Defaults to the current year. Pass the next one to load next season's list early. */
  year?: string;
  onChunk?: (chunk: ImportChunk) => void;
};

/** Write one group in a transaction, so a claim or another exec's import is never overwritten. */
function importChunk(chunk: MemberToImport[], year: string, execUid: string, execName?: string | null) {
  return withTimeout(
    runTransaction(db, async (tx) => {
      const refs = chunk.map((r) => doc(db, 'importedMembers', r.email));
      const olds = (await Promise.all(refs.map((ref) => tx.get(ref)))).map((s) => (s.exists() ? (s.data() as StoredImport) : null));

      // A member who signed up with another email can't claim the entry by themselves: an exec matched them by hand
      // last year. Carry that over, or they would show as unpaid until someone matches them again.
      const lastYear = shiftYear(year, -1);
      const mayLink = canRecordPayment(year);
      const linkedUids = olds.map((old) => (mayLink && old?.year === lastYear ? (old.claimedBy ?? null) : null));
      const read = (path: string, id: string | null): Promise<DocumentSnapshot | null> =>
        id === null ? Promise.resolve(null) : tx.get(doc(db, path, id));
      const [users, payments] = await Promise.all([
        Promise.all(linkedUids.map((uid) => read('users', uid))),
        Promise.all(linkedUids.map((uid) => read('memberships', uid && `${year}_${uid}`))),
      ]);

      // Counted inside and returned, because a transaction may run more than once.
      const count = { imported: 0, renewed: 0, linked: 0 };
      const activated = new Set<string>();
      chunk.forEach(({ name, email }, k) => {
        const fresh: ImportedMemberDoc = { name, email, year, claimedBy: null, importedBy: execUid };
        const old = olds[k];
        if (!old) {
          tx.set(refs[k], fresh);
          count.imported++;
          return;
        }
        if (!isOlderYear(old.year, year)) return;
        const user = users[k]?.exists() ? (users[k].data() as UserDoc) : null;
        const uid = linkedUids[k];
        const link = uid !== null && user && user.email !== email ? uid : null;
        const previousYears = {
          ...old.previousYears,
          [old.year]: { name: old.name ?? '', claimedBy: old.claimedBy ?? null },
        };
        tx.set(refs[k], { ...fresh, claimedBy: link, previousYears } satisfies StoredImport);
        count.renewed++;
        // One that was undone this year stays undone.
        if (link !== null && !payments[k]?.exists() && !activated.has(link)) {
          activated.add(link);
          setPayment(tx, { uid: link, year, method: 'imported', markedBy: execUid, markedByName: execName });
          count.linked++;
        }
      });
      return count;
    }),
    CHUNK_TIMEOUT_MS,
    () => new SaveTimeoutError(true),
  );
}

async function runImport(rows: MemberToImport[], opts: ImportOptions): Promise<{ report: ImportReport; error: unknown }> {
  const { execUid, execName, onChunk } = opts;
  if (!execUid) throw new Error('Sign in again to import the list.');
  const year = opts.year ?? membershipYear(serverDate());
  if (!isYearLabel(year)) throw new Error('That is not a membership year.');

  const listed = await getDocsFromServer(collection(db, 'importedMembers'));
  const current = new Map(listed.docs.map((d) => [d.id, d.data().year as unknown]));
  const todo = new Map<string, MemberToImport>(); // by email; the first row wins
  const invalid: MemberToImport[] = [];
  for (const r of rows) {
    const email = normalizeEmail(r.email);
    if (!isEmail(email)) invalid.push(r);
    else if (!todo.has(email) && (!current.has(email) || isOlderYear(current.get(email), year))) {
      todo.set(email, { name: r.name.trim().slice(0, MAX_NAME), email });
    }
  }

  const chunks: ImportChunk[] = [];
  let error: unknown = null;
  let giveUp = false;
  const add = (c: ImportChunk) => {
    chunks.push(c);
    onChunk?.(c);
  };
  if (invalid.length) add({ imported: 0, renewed: 0, linked: 0, failed: invalid, reason: 'Not a valid email.' });
  const entries = [...todo.values()];
  for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
    const chunk = entries.slice(i, i + CHUNK_SIZE);
    try {
      if (giveUp) throw error;
      add({ ...(await importChunk(chunk, year, execUid, execName)), failed: [], reason: null });
    } catch (e) {
      error ??= e;
      giveUp = giveUp || isHopeless(e);
      add({ imported: 0, renewed: 0, linked: 0, failed: chunk, reason: reasonFor(e) });
    }
  }
  const sum = (key: 'imported' | 'renewed' | 'linked') => chunks.reduce((n, c) => n + c[key], 0);
  const failed = chunks.flatMap((c) => c.failed);
  const imported = sum('imported');
  const renewed = sum('renewed');
  return {
    report: { year, imported, renewed, linked: sum('linked'), skipped: rows.length - imported - renewed - failed.length, failed, chunks },
    error,
  };
}

/**
 * Write rows to importedMembers/{email}. New emails are added. An entry from an older year is renewed: it gets this
 * year and claimedBy null so the member can claim it again, and its old name and claimedBy move to previousYears
 * (the only record of who paid but never signed up, and of which account a listed email was linked to). If an exec
 * matched it to an account by hand last year, that account is activated again. Entries of the same or a newer year
 * are never touched.
 *
 * A group that fails is in the report, with the reason; the others stay saved. A group that timed out may have been
 * saved after all: running the import again is always safe and skips whatever is already there. Throws only if
 * the current list can't be read, before anything is written.
 */
export async function importMemberList(rows: MemberToImport[], opts: ImportOptions): Promise<ImportReport> {
  return (await runImport(rows, opts)).report;
}

/** importMemberList for callers that want an error if any of it failed. */
export async function importMembers(rows: MemberToImport[], year?: string, execUid?: string): Promise<ImportResult> {
  const { report, error } = await runImport(rows, { year, execUid: execUid ?? auth?.currentUser?.uid ?? '' });
  if (error) throw error;
  return { added: report.imported, renewed: report.renewed, skipped: report.skipped + report.failed.length };
}

export type ImportRow = ImportedMemberDoc;

/** Unclaimed people on the year's list whose name or email matches, sorted by name; the first 20. */
export async function searchImports(q: string, year: string = membershipYear(serverDate())): Promise<ImportRow[]> {
  if (!q.trim()) return [];
  const snap = await getDocsFromServer(
    query(collection(db, 'importedMembers'), where('year', '==', year), where('claimedBy', '==', null)),
  );
  return filterMembers(snap.docs.map((d) => d.data() as ImportRow), q)
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, SEARCH_LIMIT);
}

/** Manually link an imported entry to a signed-up member: records the membership and claims the entry. */
export async function linkImport(email: string, uid: string, execUid: string, execName?: string | null): Promise<void> {
  const id = normalizeEmail(email);
  const year = membershipYear(serverDate());
  await saveNow(async (tx) => {
    const importRef = doc(db, 'importedMembers', id);
    const imp = await tx.get(importRef);
    if (!imp.exists()) throw new Error('Not on the imported list');
    const data = imp.data() as ImportedMemberDoc;
    // Their own link is fine: that is a payment that was undone and is being put back.
    if ((data.claimedBy ?? null) !== null && data.claimedBy !== uid) throw new Error('Already linked');
    if (data.year !== year) throw new Error('That list entry is for a different year');
    const current = await tx.get(doc(db, 'memberships', `${year}_${uid}`));
    if (current.exists() && isPaid(current.data() as MembershipDoc)) throw new Error(ALREADY_PAID);
    setPayment(tx, { uid, year, method: 'imported', markedBy: execUid, markedByName: execName });
    tx.update(importRef, { claimedBy: uid, importedBy: execUid });
  });
}
