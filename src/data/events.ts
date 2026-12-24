import {
  collection, doc, getDocsFromServer, onSnapshot, orderBy, query, serverTimestamp, type Timestamp,
} from 'firebase/firestore';
import { isCalendarDate } from '../domain/calendarDate';
import { cardStatus } from '../domain/cardStatus';
import { checkinOutcome, type DoorOutcome } from '../domain/checkin';
import { membershipYear } from '../domain/membershipYear';
import { serverDate } from '../domain/serverClock';
import { db } from '../firebase';
import type { CheckinDoc, EventDoc, MembershipDoc, UserDoc } from '../types';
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
  await saveNow((tx) => void tx.set(ref, { ...fields, createdBy: execUid, nonMemberCount: 0 }));
  return ref.id;
}

export async function updateEvent(id: string, input: { name: string; date: string }): Promise<void> {
  const fields = eventFields(input);
  await saveNow((tx) => void tx.update(doc(db, 'events', id), fields));
}

/** Firestore takes at most 500 writes at once. */
const DELETE_CHUNK = 400;

/** Delete an event and its check-ins, which would otherwise stay behind unseen. For owners; throws OWNER_ONLY_DELETE. */
export async function deleteEvent(id: string): Promise<void> {
  const eventRef = doc(db, 'events', id);
  const checkins = (await getDocsFromServer(collection(db, 'events', id, 'checkins'))).docs.map((d) => d.ref);
  try {
    // The event goes with the last group, so a failure part way leaves it there to delete again.
    do {
      const group = checkins.splice(0, DELETE_CHUNK);
      const last = checkins.length === 0;
      await saveNow((tx) => {
        group.forEach((ref) => tx.delete(ref));
        if (last) tx.delete(eventRef);
      });
    } while (checkins.length > 0);
  } catch (e) {
    if ((e as { code?: string } | null)?.code === 'permission-denied') throw new Error(OWNER_ONLY_DELETE);
    throw e;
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

/** Add or take back one non-member. Never goes below 0. Returns the new count. */
export async function addNonMember(eventId: string, delta: 1 | -1 = 1): Promise<number> {
  const ref = doc(db, 'events', eventId);
  return saveNow(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error(EVENT_MISSING);
    const count = (snap.data() as EventDoc).nonMemberCount ?? 0;
    const next = Math.max(0, count + delta);
    if (next !== count) tx.update(ref, { nonMemberCount: next });
    return next;
  });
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
 */
export function useEvent(id: string): { event: EventRow | null; status: EventStatus; offline: boolean } {
  const { data: event, from, failed, offline } = useLive(id, listenEvent);
  let status: EventStatus = 'loading';
  if (failed) status = 'error';
  else if (event) status = 'ready';
  else if (from === 'server') status = 'missing';
  else if (offline) status = 'error';
  return { event, status, offline };
}

export type Attendance = {
  event: EventDoc | null;
  members: CheckinDoc[];
  nonMemberCount: number;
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
  const missing = event.from === 'server' && event.data === null && !event.failed;
  const error = event.failed || checkins.failed;
  const waiting = (part: { data: unknown; offline: boolean }) => part.data === null && !part.offline;
  return {
    event: event.data,
    members: checkins.data ?? NO_CHECKINS,
    nonMemberCount: event.data?.nonMemberCount ?? 0,
    loading: !error && !missing && (waiting(event) || waiting(checkins)),
    error,
    offline: event.offline || checkins.offline,
    missing,
  };
}
