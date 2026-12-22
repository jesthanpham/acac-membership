import { useSyncExternalStore } from 'react';
import type { LiveStatus } from '@/data/memberships';

type Row = { year: string; voidedAt?: unknown };
type Answer = { memberships: Row[] | null; fromCache: boolean; status: LiveStatus };
const NOTHING: Answer = { memberships: null, fromCache: true, status: 'loading' };

let answer = NOTHING;
const listeners = new Set<() => void>();
const set = (next: Answer) => {
  answer = next;
  listeners.forEach((l) => l());
};

/** Stands in for the Firestore listener behind useMyMemberships. Every push is a new array, as it is for real. */
export const fakeMemberships = {
  reset: () => set(NOTHING),
  push: (rows: Row[], fromCache = false) => set({ memberships: [...rows], fromCache, status: 'ready' }),
  fail: () => set({ ...answer, status: 'error' }),
  useMyMemberships: () =>
    useSyncExternalStore(
      (l) => {
        listeners.add(l);
        return () => listeners.delete(l);
      },
      () => answer,
    ),
};
