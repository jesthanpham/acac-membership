import {
  collection, doc, getDocsFromServer, onSnapshot, orderBy, query, serverTimestamp, type Timestamp,
} from 'firebase/firestore';
import { isCalendarDate } from '../domain/calendarDate';
import { cardStatus } from '../domain/cardStatus';
import { checkinOutcome, type DoorOutcome } from '../domain/checkin';
import { membershipYear } from '../domain/membershipYear';
import { serverDate } from '../domain/serverClock';
import { db } from '../firebase';
import type { CheckinDoc, EventDoc, MembershipDoc, NonMemberCountDoc, UndoneCheckinDoc, UserDoc } from '../types';
import { UNKNOWN_MEMBER } from './memberships';
import { saveNow } from './saving';
import { useLive, type Listen } from './useLive';

export type EventRow = EventDoc & { id: string };
export type DoorCheckInResult = {
  outcome: DoorOutcome;
  member: UserDoc & { uid: string };
  /** For a duplicate: when the first scan was saved, and the exec who made it. */
  firstScannedAt?: Date;
  scannedBy?: string;
};

export const EVENT_MISSING = 'This event no longer exists';
export const NOT_SIGNED_IN = 'Sign in again to check people in';
export const BAD_EVENT_NAME = 'Give the event a name.';
export const BAD_EVENT_DATE = 'Enter a real date, like 2026-09-10.';
export const LONG_EVENT_NAME = 'Use a shorter name, 120 characters at most.';
export const OWNER_ONLY_DELETE = 'Only an owner can delete an event.';
export const CHECKIN_CHANGED = 'They were checked in again after you opened this. Close it and check the new time.';

function eventFields(input: { name: string; date: string }): { name: string; date: string } {
  const name = input.name.trim();
  const date = input.date.trim();
  if (!name) throw new Error(BAD_EVENT_NAME);
  if (name.length > 120) throw new Error(LONG_EVENT_NAME);
  if (!isCalendarDate(date)) throw new Error(BAD_EVENT_DATE);
  return { name, date };
}

export async function createEvent(name: string, date: string, execUid: string): Promise<string> {
  const fields = eventFields({ name, date });
  if (!execUid) throw new Error(NOT_SIGNED_IN);
  const ref = doc(collection(db, 'events'));
  await saveNow((tx) => void tx.set(ref, { ...fields, createdBy: execUid }));
  return ref.id;
}

export async function updateEvent(id: string, input: { name: string; date: string }): Promise<void> {
  const fields = eventFields(input);
  await saveNow((tx) => void tx.update(doc(db, 'events', id), fields));
}

const nonMemberRef = (eventId: string) => doc(db, 'events', eventId, 'counts', 'nonMembers');

/** Firestore takes at most 500 writes at once. */
const DELETE_CHUNK = 400;

/**
 * Delete an event, its non-member count, its check-ins and its undone check-ins, which would otherwise stay behind
 * unseen. For owners; throws OWNER_ONLY_DELETE.
 *
 * The rules only let an undone entry go with its event or after it. So the check-ins go first in groups, then the
 * event with as many entries as fit, then whatever is left. A failure before the event is gone leaves it there to
 * delete again. One after that can leave check-ins or entries with no event, which the app no longer offers to delete;
 * delete-member.mjs still finds them.
 */
export async function deleteEvent(id: string): Promise<void> {
  const eventRef = doc(db, 'events', id);
  const all = async (name: string) => (await getDocsFromServer(collection(db, 'events', id, name))).docs.map((d) => d.ref);
  const [checkins, undone] = await Promise.all([all('checkins'), all('undoneCheckins')]);
  const remove = (refs: (typeof eventRef)[]) => saveNow((tx) => refs.forEach((ref) => tx.delete(ref)));
  try {
    while (checkins.length > DELETE_CHUNK) await remove(checkins.splice(0, DELETE_CHUNK));
    await remove([...checkins, ...undone.splice(0, DELETE_CHUNK - checkins.length), eventRef, nonMemberRef(id)]);
    // The entries that didn't fit, and anything another exec saved meanwhile. The rules take no more without the event.
    const left = (await Promise.all([all('checkins'), all('undoneCheckins')])).flat();
    while (left.length > 0) await remove(left.splice(0, DELETE_CHUNK));
  } catch (e) {
    if ((e as { code?: string } | null)?.code === 'permission-denied') throw new Error(OWNER_ONLY_DELETE);
    throw e;
  }
}

/** The ID of the entry for an undone check-in. The rules work it out the same way, in whole milliseconds. */
const undoneId = (uid: string, { seconds, nanoseconds }: Timestamp) => `${uid}_${seconds * 1000 + Math.floor(nanoseconds / 1e6)}`;

/**
 * Take back one check-in, so the member can be scanned again, and keep a record of it in the same transaction.
 * `checkin` is what the exec was looking at. Does nothing if it is already undone; throws CHECKIN_CHANGED if the
 * member has been undone and scanned again since.
 */
export async function undoCheckIn(eventId: string, checkin: Pick<CheckinDoc, 'uid' | 'scannedAt'>, execUid: string): Promise<void> {
  if (!execUid) throw new Error(NOT_SIGNED_IN);
  const { uid, scannedAt: seen } = checkin;
  const undo = () =>
    saveNow(async (tx) => {
      const ref = doc(db, 'events', eventId, 'checkins', uid);
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const { name, scannedAt, scannedBy } = snap.data() as CheckinDoc;
      if (scannedAt.seconds !== seen.seconds || scannedAt.nanoseconds !== seen.nanoseconds) throw new Error(CHECKIN_CHANGED);
      const entry = { uid, name, scannedAt, scannedBy, undoneBy: execUid, undoneAt: serverTimestamp() };
      tx.set(doc(db, 'events', eventId, 'undoneCheckins', undoneId(uid, scannedAt)), entry satisfies Record<keyof UndoneCheckinDoc, unknown>);
      tx.delete(ref);
    });
  try {
    await undo();
  } catch (e) {
    // Two execs undoing at once: the slower write is refused, and trying again finds the check-in gone.
    if ((e as { code?: string } | null)?.code !== 'permission-denied') throw e;
    await undo();
  }
}

/**
 * Check a member in at the door. One transaction reads the event, the existing check-in, the member and this
 * year's membership doc, so two execs scanning the same card at once produce exactly one check-in. A paid member
 * with no approved photo is checked in too, as 'member-no-photo'.
 */
export async function checkInAtDoor(eventId: string, uid: string, execUid: string): Promise<DoorCheckInResult> {
  if (!execUid) throw new Error(NOT_SIGNED_IN);
  const now = serverDate();
  const year = membershipYear(now);
  return saveNow(async (tx) => {
    const checkinRef = doc(db, 'events', eventId, 'checkins', uid);
    const [eventSnap, existingSnap, userSnap, membershipSnap] = await Promise.all([
      tx.get(doc(db, 'events', eventId)),
      tx.get(checkinRef),
      tx.get(doc(db, 'users', uid)),
      tx.get(doc(db, 'memberships', `${year}_${uid}`)),
    ]);
    if (!eventSnap.exists()) throw new Error(EVENT_MISSING);
    if (!userSnap.exists()) throw new Error(UNKNOWN_MEMBER);
    const member = { ...(userSnap.data() as UserDoc), uid };
    const existing = existingSnap.exists() ? (existingSnap.data() as CheckinDoc) : null;
    const status = cardStatus(membershipSnap.exists() ? [membershipSnap.data() as MembershipDoc] : [], now);
    const outcome = checkinOutcome(status, existing, !!member.photoPath);
    if (outcome === 'member' || outcome === 'member-no-photo') {
      tx.set(checkinRef, { uid, name: member.name, scannedAt: serverTimestamp(), scannedBy: execUid });
    }
    if (outcome !== 'duplicate') return { outcome, member };
    const first = existing?.scannedAt as Timestamp | undefined;
    return { outcome, member, firstScannedAt: first?.toDate(), scannedBy: existing?.scannedBy };
  });
}

/**
 * Add or take back one non-member. Never goes below 0. Returns the new count. An event from before the count had its
 * own document starts from the number on the event. The event is only read: a write to it would make every check-in
 * running at that moment start over.
 */
export async function addNonMember(eventId: string, delta: 1 | -1 = 1): Promise<number> {
  const eventRef = doc(db, 'events', eventId);
  const countRef = nonMemberRef(eventId);
  const add = () =>
    saveNow(async (tx) => {
      const [eventSnap, countSnap] = await Promise.all([tx.get(eventRef), tx.get(countRef)]);
      if (!eventSnap.exists()) throw new Error(EVENT_MISSING);
      const count = countSnap.exists()
        ? (countSnap.data() as NonMemberCountDoc).count
        : (eventSnap.data() as EventDoc).nonMemberCount ?? 0;
      const next = Math.max(0, count + delta);
      if (next !== count) tx.set(countRef, { count: next } satisfies NonMemberCountDoc);
      return next;
    });
  try {
    return await add();
  } catch (e) {
    // Two execs making the first tap at once: if the slower one is refused, trying again counts on from the other.
    if ((e as { code?: string } | null)?.code !== 'permission-denied') throw e;
    return add();
  }
}

const NO_EVENTS: EventRow[] = [];
const NO_CHECKINS: CheckinDoc[] = [];

const listenEvents: Listen<EventRow[]> = (_key, next, fail) =>
  onSnapshot(
    query(collection(db, 'events'), orderBy('date', 'desc')),
    { includeMetadataChanges: true },
    (s) => next(s.empty && s.metadata.fromCache ? null : s.docs.map((d) => ({ ...(d.data() as EventDoc), id: d.id })), s.metadata.fromCache),
    fail,
  );

const listenEvent: Listen<EventRow> = (id, next, fail) =>
  onSnapshot(
    doc(db, 'events', id),
    { includeMetadataChanges: true },
    (s) => next(s.exists() ? { ...(s.data() as EventDoc), id } : null, s.metadata.fromCache),
    fail,
  );

/** `count` is null once the server says there is no document. Nothing in the cache is not an answer. */
const listenNonMembers: Listen<{ count: number | null }> = (eventId, next, fail) =>
  onSnapshot(
    nonMemberRef(eventId),
    { includeMetadataChanges: true },
    (s) => {
      const count = s.exists() ? (s.data() as NonMemberCountDoc).count : null;
      next(count === null && s.metadata.fromCache ? null : { count }, s.metadata.fromCache);
    },
    fail,
  );

/**
 * The live non-member count. With no count document it is the number on the event, or 0. Undefined while that isn't
 * known, or while the listener is refused.
 */
function useNonMemberCount(eventId: string, event: EventRow | null): number | undefined {
  const { data, failed } = useLive(eventId, listenNonMembers);
  if (failed || !data) return undefined;
  return data.count ?? (event ? (event.nonMemberCount ?? 0) : undefined);
}

const listenCheckins: Listen<CheckinDoc[]> = (eventId, next, fail) =>
  onSnapshot(
    query(collection(db, 'events', eventId, 'checkins'), orderBy('scannedAt', 'desc')),
    { includeMetadataChanges: true },
    (s) => next(s.empty && s.metadata.fromCache ? null : s.docs.map((d) => d.data() as CheckinDoc), s.metadata.fromCache),
    fail,
  );

/**
 * Live events, newest date first. `error` is set while the listener is refused; it keeps trying, and the last list
 * stays. `offline` means the list may be out of date, or never came: `loaded` is then true with an empty list.
 */
export function useEvents(): { events: EventRow[]; loaded: boolean; error: boolean; offline: boolean } {
  const { data, failed, offline } = useLive('events', listenEvents);
  return { events: data ?? NO_EVENTS, loaded: data !== null || failed || offline, error: failed, offline };
}

export type EventStatus = 'loading' | 'ready' | 'missing' | 'error';

/**
 * One live event. 'missing' only once the server says so. 'error' while the listener is refused (it keeps trying and
 * the last event stays), and when offline with no event to show. With an event, offline keeps the status 'ready'.
 * The non-member count comes from useNonMemberCount and changes none of that.
 */
export function useEvent(id: string): { event: EventRow | null; nonMemberCount: number | undefined; status: EventStatus; offline: boolean } {
  const { data: event, from, failed, offline } = useLive(id, listenEvent);
  const nonMemberCount = useNonMemberCount(id, event);
  let status: EventStatus = 'loading';
  if (failed) status = 'error';
  else if (event) status = 'ready';
  else if (from === 'server') status = 'missing';
  else if (offline) status = 'error';
  return { event, nonMemberCount, status, offline };
}

export type Attendance = {
  event: EventDoc | null;
  members: CheckinDoc[];
  /** Undefined while unknown, which can outlast `loading`. */
  nonMemberCount: number | undefined;
  /** The event or its check-ins have not arrived yet, so the counts mean nothing. */
  loading: boolean;
  /** A listener is refused, so the counts may be out of date. It keeps trying. */
  error: boolean;
  /** The counts may be out of date, or never came: `event` is then null, or `members` empty. */
  offline: boolean;
  /** The event does not exist (any more). */
  missing: boolean;
};

/** Live event doc plus its check-ins (newest first). */
export function useAttendance(eventId: string): Attendance {
  const event = useLive(eventId, listenEvent);
  const checkins = useLive(eventId, listenCheckins);
  const nonMemberCount = useNonMemberCount(eventId, event.data);
  const missing = event.from === 'server' && event.data === null && !event.failed;
  const error = event.failed || checkins.failed;
  const waiting = (part: { data: unknown; offline: boolean }) => part.data === null && !part.offline;
  return {
    event: event.data,
    members: checkins.data ?? NO_CHECKINS,
    nonMemberCount,
    loading: !error && !missing && (waiting(event) || waiting(checkins)),
    error,
    offline: event.offline || checkins.offline,
    missing,
  };
}
