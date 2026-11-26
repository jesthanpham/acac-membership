import { httpsCallable } from 'firebase/functions';
import { collection, onSnapshot, query, where, type Unsubscribe } from 'firebase/firestore';
import type { MembershipDoc } from '../types';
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
