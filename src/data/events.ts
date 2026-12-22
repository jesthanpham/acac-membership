import {
  collection, doc, getDocsFromServer, onSnapshot, orderBy, query, serverTimestamp, type Timestamp,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { isCalendarDate } from '../domain/calendarDate';
import { cardStatus } from '../domain/cardStatus';
import { checkinOutcome, type DoorOutcome } from '../domain/checkin';
import { membershipYear } from '../domain/membershipYear';
import { serverDate } from '../domain/serverClock';
import { db } from '../firebase';
import type { CheckinDoc, EventDoc, MembershipDoc, UserDoc } from '../types';
import { keepListening } from './keepListening';
import { UNKNOWN_MEMBER } from './memberships';
import { saveNow } from './saving';

export type EventRow = EventDoc & { id: string };
export type DoorCheckInResult = {
  outcome: DoorOutcome;
  member: UserDoc & { uid: string };
  /** For a duplicate: when the first scan was saved, and the exec who made it. */
  firstScannedAt?: Date;
  scannedBy?: string;
};
export type CheckInResult = Omit<DoorCheckInResult, 'outcome'> & { outcome: 'member' | 'duplicate' | 'not-member' };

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

/** checkInAtDoor for a caller that doesn't tell a missing photo apart: 'member-no-photo' comes back as 'member'. */
export async function checkIn(eventId: string, uid: string, execUid: string): Promise<CheckInResult> {
  const res = await checkInAtDoor(eventId, uid, execUid);
  return { ...res, outcome: res.outcome === 'member-no-photo' ? 'member' : res.outcome };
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

/**
 * Live events, newest date first. `error` is set while the listener is down (offline with no cache, or denied);
 * it keeps trying, and the last list stays.
 */
export function useEvents(): { events: EventRow[]; loaded: boolean; error: boolean } {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  useEffect(
    () =>
      keepListening((ok, fail) =>
        onSnapshot(
          query(collection(db, 'events'), orderBy('date', 'desc')),
          { includeMetadataChanges: true },
          (snap) => {
            ok();
            if (snap.empty && snap.metadata.fromCache) return; // offline, not "no events"
            setEvents(snap.docs.map((d) => ({ ...(d.data() as EventDoc), id: d.id })));
            setError(false);
            setLoaded(true);
          },
          (e) => {
            console.warn('useEvents failed', e);
            setError(true);
            setLoaded(true);
            fail();
          },
        ),
      ),
    [],
  );
  return { events, loaded, error };
}

export type EventStatus = 'loading' | 'ready' | 'missing' | 'error';

/** One live event. 'missing' only once the server says so. On 'error' it keeps trying and the last event stays. */
export function useEvent(id: string): { event: EventRow | null; status: EventStatus } {
  const [state, setState] = useState<{ id: string; event: EventRow | null; status: EventStatus } | null>(null);
  useEffect(
    () =>
      keepListening((ok, fail) =>
        onSnapshot(
          doc(db, 'events', id),
          { includeMetadataChanges: true },
          (s) => {
            ok();
            if (s.exists()) setState({ id, event: { ...(s.data() as EventDoc), id }, status: 'ready' });
            else if (!s.metadata.fromCache) setState({ id, event: null, status: 'missing' });
          },
          (e) => {
            console.warn('useEvent failed', e);
            setState((old) => ({ id, event: old?.id === id ? old.event : null, status: 'error' }));
            fail();
          },
        ),
      ),
    [id],
  );
  return state?.id === id ? { event: state.event, status: state.status } : { event: null, status: 'loading' };
}

export type Attendance = {
  event: EventDoc | null;
  members: CheckinDoc[];
  nonMemberCount: number;
  /** The event or its check-ins have not arrived yet, so the counts mean nothing. */
  loading: boolean;
  /** A listener is down, so the counts may be out of date. It keeps trying. */
  error: boolean;
  /** The event does not exist (any more). */
  missing: boolean;
};

/** Live event doc plus its check-ins (newest first). */
export function useAttendance(eventId: string): Attendance {
  const { event, status } = useEvent(eventId);
  const [state, setState] = useState<{ id: string; members: CheckinDoc[] | null; error: boolean } | null>(null);
  useEffect(
    () =>
      keepListening((ok, fail) =>
        onSnapshot(
          query(collection(db, 'events', eventId, 'checkins'), orderBy('scannedAt', 'desc')),
          { includeMetadataChanges: true },
          (s) => {
            ok();
            if (s.empty && s.metadata.fromCache) return;
            setState({ id: eventId, members: s.docs.map((d) => d.data() as CheckinDoc), error: false });
          },
          (e) => {
            console.warn('attendance checkins failed', e);
            setState((old) => ({ id: eventId, members: old?.id === eventId ? old.members : null, error: true }));
            fail();
          },
        ),
      ),
    [eventId],
  );
  const checkins = state?.id === eventId ? state : null;
  const error = status === 'error' || !!checkins?.error;
  return {
    event,
    members: checkins?.members ?? [],
    nonMemberCount: event?.nonMemberCount ?? 0,
    loading: !error && status !== 'missing' && (status === 'loading' || !checkins),
    error,
    missing: status === 'missing',
  };
}
