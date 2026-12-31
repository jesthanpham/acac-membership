import { collection, doc, getDocFromServer, getDocsFromServer, query, runTransaction, where, type DocumentSnapshot } from 'firebase/firestore';
import { isPaid } from '../domain/cardStatus';
import { isEmail, normalizeEmail } from '../domain/email';
import { filterMembers } from '../domain/memberSearch';
import { isYearLabel, membershipYear, shiftYear } from '../domain/membershipYear';
import { serverDate } from '../domain/serverClock';
import { withTimeout } from '../domain/timeout';
import type { ImportedMemberDoc, MembershipDoc, UserDoc } from '../types';
import { db } from '../firebase';
import { reportFailure } from '../report/reportFailure';
import { ALREADY_PAID, nextMemberNo, requireServerTime, saveWithNumber, setPayment, UNKNOWN_MEMBER, updateMember } from './memberships';
import { SaveTimeoutError } from './saving';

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
/**
 * Someone left on this year's list by an import for next year, because an entry holds one year only:
 * - 'not-signed-up': they have not used this year's entry yet, and moving it would leave them unpaid
 * - 'matched': an exec matched the entry to their account by hand, and next year's payment can't be recorded yet, so
 *   the match would be lost. Works from January 1 of the calendar year the new membership year starts in.
 * Import them again later.
 */
export type KeptMember = MemberToImport & { why: 'not-signed-up' | 'matched' };

/** One group of the list. It is saved whole or not at all. */
export type ImportChunk = {
  /** New on the list. */
  imported: number;
  /** On an earlier year's list, now on this one. */
  renewed: number;
  /** Renewed ones activated straight away, because an exec had matched them to an account last year. */
  linked: number;
  /** Not moved to next year yet. */
  kept?: KeptMember[];
  failed: MemberToImport[];
  /** Why `failed` failed, ready to show. Null if nothing did. */
  reason: string | null;
};
export type ImportReport = {
  year: string;
  imported: number;
  renewed: number;
  linked: number;
  /** Already on that year's list, in the list twice, or in `kept`. */
  skipped: number;
  /** Not moved to next year yet, so still on this year's list. Always set by importMemberList. */
  kept?: KeptMember[];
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
async function importChunk(chunk: MemberToImport[], year: string, execUid: string, execName?: string | null) {
  const { unnumbered, ...count } = await withTimeout(
    runTransaction(db, async (tx) => {
      const refs = chunk.map((r) => doc(db, 'importedMembers', r.email));
      const olds = (await Promise.all(refs.map((ref) => tx.get(ref)))).map((s) => (s.exists() ? (s.data() as StoredImport) : null));

      // A member who signed up with another email can't claim the entry by themselves: an exec matched them by hand
      // last year. Carry that over, or they would show as unpaid until someone matches them again.
      const lastYear = shiftYear(year, -1);
      const thisYear = membershipYear(serverDate());
      const mayLink = canRecordPayment(year);
      const linkedUids = olds.map((old) => (old?.year === lastYear ? (old.claimedBy ?? null) : null));
      const read = (path: string, id: string | null): Promise<DocumentSnapshot | null> =>
        id === null ? Promise.resolve(null) : tx.get(doc(db, path, id));
      const [users, payments] = await Promise.all([
        Promise.all(linkedUids.map((uid) => read('users', uid))),
        Promise.all(linkedUids.map((uid) => read('memberships', uid && `${year}_${uid}`))),
      ]);

      // Counted inside and returned, because a transaction may run more than once.
      const count = { imported: 0, renewed: 0, linked: 0, kept: [] as KeptMember[], unnumbered: [] as string[] };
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
        const unused = (old.claimedBy ?? null) === null;
        if (old.year === thisYear && (unused || (link !== null && !mayLink))) {
          count.kept.push({ name, email, why: unused ? 'not-signed-up' : 'matched' });
          return;
        }
        const previousYears = {
          ...old.previousYears,
          [old.year]: { name: old.name ?? '', claimedBy: old.claimedBy ?? null },
        };
        tx.set(refs[k], { ...fresh, claimedBy: link, previousYears } satisfies StoredImport);
        count.renewed++;
        // One that was undone this year stays undone.
        if (link !== null && !payments[k]?.exists() && !activated.has(link)) {
          activated.add(link);
          setPayment(tx, { uid: link, year, method: 'imported', markedBy: execUid, markedByName: execName, carriedOver: true }, null);
          count.linked++;
          if ((user?.memberNo ?? null) === null) count.unnumbered.push(link);
        }
      });
      return count;
    }),
    CHUNK_TIMEOUT_MS,
    () => new SaveTimeoutError(true),
  );
  // The rules allow one new member number per save. The group is saved by now, so a failure here must not report it as
  // failed. Rarely needed: someone matched last year got a number then.
  for (const uid of unnumbered) await giveMemberNo(uid).catch((e) => reportFailure('memberNumber', e));
  return count;
}

async function giveMemberNo(uid: string): Promise<void> {
  await saveWithNumber(async (tx) => {
    const user = await tx.get(doc(db, 'users', uid));
    if (user.exists()) updateMember(tx, uid, await nextMemberNo(tx, user.data() as UserDoc));
  });
}

/**
 * Write rows to importedMembers/{email}. New emails are added. An entry from an older year is renewed: it gets this
 * year and claimedBy null so the member can claim it again, and its old name and claimedBy move to previousYears
 * (the only record of who paid but never signed up, and of which account a listed email was linked to). If an exec
 * matched it to an account by hand last year, that account is activated again. Entries of the same or a newer year
 * are never touched. An import for next year leaves some people on this year's list: see KeptMember.
 *
 * A group that fails is in the report, with the reason; the others stay saved. A group that timed out may have been
 * saved after all: running the import again is always safe and skips whatever is already there. Throws only
 * before anything is written: if the current list can't be read, or NO_SERVER_TIME.
 */
export async function importMemberList(rows: MemberToImport[], opts: ImportOptions): Promise<ImportReport> {
  const { execUid, execName, onChunk } = opts;
  if (!execUid) throw new Error('Sign in again to import the list.');
  await requireServerTime();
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
  let lost: unknown = null;
  const add = (c: ImportChunk) => {
    chunks.push(c);
    onChunk?.(c);
  };
  if (invalid.length) add({ imported: 0, renewed: 0, linked: 0, failed: invalid, reason: 'Not a valid email.' });
  const entries = [...todo.values()];
  for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
    const chunk = entries.slice(i, i + CHUNK_SIZE);
    try {
      if (lost) throw lost;
      add({ ...(await importChunk(chunk, year, execUid, execName)), failed: [], reason: null });
    } catch (e) {
      if (!lost) reportFailure('importList', e); // the rest of the list repeats the same error
      if (isHopeless(e)) lost = e;
      add({ imported: 0, renewed: 0, linked: 0, failed: chunk, reason: reasonFor(e) });
    }
  }
  const sum = (key: 'imported' | 'renewed' | 'linked') => chunks.reduce((n, c) => n + c[key], 0);
  const failed = chunks.flatMap((c) => c.failed);
  const imported = sum('imported');
  const renewed = sum('renewed');
  return {
    year,
    imported,
    renewed,
    linked: sum('linked'),
    skipped: rows.length - imported - renewed - failed.length,
    kept: chunks.flatMap((c) => c.kept ?? []),
    failed,
    chunks,
  };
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

/**
 * The entry on the year's list under exactly this email, if nobody has claimed it. That is someone who already paid
 * and only has to confirm their email, so an exec should not take their money again.
 */
export async function findListEntry(email: string, year: string): Promise<ImportRow | null> {
  const id = normalizeEmail(email);
  if (!isEmail(id)) return null;
  const snap = await getDocFromServer(doc(db, 'importedMembers', id));
  const entry = snap.exists() ? (snap.data() as ImportRow) : null;
  return entry && entry.year === year && (entry.claimedBy ?? null) === null ? entry : null;
}

/**
 * Manually link an imported entry to a signed-up member: records the membership, claims the entry, and gives them a
 * member number if it is their first. `idCheckedName` is the name on the entry that the exec compared with the person's
 * ID. Without it nothing is written, and nor if the entry carries another name by now.
 */
export async function linkImport(
  email: string,
  uid: string,
  execUid: string,
  execName: string | null | undefined,
  check: { idCheckedName: string },
): Promise<void> {
  const idCheckedName = check?.idCheckedName;
  if (!idCheckedName?.trim()) throw new Error('Check their ID against the name on the list first');
  await requireServerTime();
  const id = normalizeEmail(email);
  const year = membershipYear(serverDate());
  await saveWithNumber(async (tx) => {
    const importRef = doc(db, 'importedMembers', id);
    const imp = await tx.get(importRef);
    if (!imp.exists()) throw new Error('Not on the imported list');
    const data = imp.data() as ImportedMemberDoc;
    // Their own link is fine: that is a payment that was undone and is being put back.
    if ((data.claimedBy ?? null) !== null && data.claimedBy !== uid) throw new Error('Already linked');
    if (data.year !== year) throw new Error('That list entry is for a different year');
    // An owner can delete an entry and import it again between the pick and the save.
    if (data.name !== idCheckedName) throw new Error('List entry changed, check again');
    const [user, snap] = await Promise.all([tx.get(doc(db, 'users', uid)), tx.get(doc(db, 'memberships', `${year}_${uid}`))]);
    if (!user.exists()) throw new Error(UNKNOWN_MEMBER);
    const current = snap.exists() ? (snap.data() as MembershipDoc) : null;
    if (isPaid(current)) throw new Error(ALREADY_PAID);
    const memberNo = await nextMemberNo(tx, user.data() as UserDoc);
    setPayment(tx, { uid, year, method: 'imported', markedBy: execUid, markedByName: execName, idChecked: true }, current);
    updateMember(tx, uid, memberNo);
    tx.update(importRef, { claimedBy: uid, importedBy: execUid });
  });
}
