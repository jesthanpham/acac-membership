import {
  addDoc, collection, doc, increment, onSnapshot, orderBy, query, runTransaction, serverTimestamp, updateDoc, type Timestamp,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { cardStatus } from '../domain/cardStatus';
import { checkinOutcome } from '../domain/checkin';
import { membershipYear } from '../domain/membershipYear';
import { db } from '../firebase';
import type { CheckinDoc, EventDoc, UserDoc } from '../types';

export type EventRow = EventDoc & { id: string };
export type CheckInResult = {
  outcome: 'member' | 'duplicate' | 'not-member';
  member: UserDoc & { uid: string };
  firstScannedAt?: Date;
};

export async function createEvent(name: string, date: string, execUid: string): Promise<string> {
  const ref = await addDoc(collection(db, 'events'), { name: name.trim(), date, createdBy: execUid, nonMemberCount: 0 });
  return ref.id;
}

/**
 * Check a member in at the door. One transaction reads the existing check-in, the member and this year's
 * membership doc, so two execs scanning the same card at once produce exactly one check-in.
 */
export function checkIn(eventId: string, uid: string, execUid: string): Promise<CheckInResult> {
  const year = membershipYear(new Date());
  return runTransaction(db, async (tx) => {
    const checkinRef = doc(db, 'events', eventId, 'checkins', uid);
    const existingSnap = await tx.get(checkinRef);
    const userSnap = await tx.get(doc(db, 'users', uid));
    const membershipSnap = await tx.get(doc(db, 'memberships', `${year}_${uid}`));
    if (!userSnap.exists()) throw new Error('Unknown member');
    const member = { ...(userSnap.data() as UserDoc), uid };
    const existing = existingSnap.exists() ? (existingSnap.data() as CheckinDoc) : null;
    const status = cardStatus(membershipSnap.exists() ? [{ year }] : [], new Date());
    const outcome = checkinOutcome(status, existing);
    if (outcome === 'member') {
      tx.set(checkinRef, { uid, name: member.name, scannedAt: serverTimestamp(), scannedBy: execUid });
    }
    const first = existing?.scannedAt as Timestamp | undefined;
    return { outcome, member, firstScannedAt: outcome === 'duplicate' ? first?.toDate() : undefined };
  });
}

export async function addNonMember(eventId: string): Promise<void> {
  await updateDoc(doc(db, 'events', eventId), { nonMemberCount: increment(1) });
}

/** Live events, newest date first. `error` is set if the listener fails (offline with no cache, or denied). */
export function useEvents(): { events: EventRow[]; loaded: boolean; error: boolean } {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'events'), orderBy('date', 'desc')),
      (snap) => {
        setEvents(snap.docs.map((d) => ({ ...(d.data() as EventDoc), id: d.id })));
        setError(false);
        setLoaded(true);
      },
      (e) => {
        console.warn('useEvents failed', e);
        setError(true);
        setLoaded(true);
      },
    );
    return unsub;
  }, []);
  return { events, loaded, error };
}

/** Live event doc plus its check-ins (newest first). */
export function useAttendance(eventId: string): { event: EventDoc | null; members: CheckinDoc[]; nonMemberCount: number } {
  const [event, setEvent] = useState<EventDoc | null>(null);
  const [members, setMembers] = useState<CheckinDoc[]>([]);
  useEffect(() => {
    const u1 = onSnapshot(
      doc(db, 'events', eventId),
      (s) => setEvent(s.exists() ? (s.data() as EventDoc) : null),
      (e) => console.warn('attendance event failed', e),
    );
    const u2 = onSnapshot(
      query(collection(db, 'events', eventId, 'checkins'), orderBy('scannedAt', 'desc')),
      (s) => setMembers(s.docs.map((d) => d.data() as CheckinDoc)),
      (e) => console.warn('attendance checkins failed', e),
    );
    return () => {
      u1();
      u2();
    };
  }, [eventId]);
  return { event, members, nonMemberCount: event?.nonMemberCount ?? 0 };
}
