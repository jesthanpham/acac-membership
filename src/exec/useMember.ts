import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { getMembership, getUser } from '@/data/memberships';
import { membershipYear } from '@/domain/membershipYear';
import { withTimeout } from '@/domain/timeout';
import { serverDate } from '@/domain/serverClock';
import { reportFailure } from '@/report/reportFailure';
import type { MembershipDoc, UserDoc } from '@/types';
import { saveErrorText } from './saveError';
import { useSaving } from './useSaving';

/** On a connection that has gone quiet a read can hang; after this the page says it couldn't load and offers Retry. */
export const LOAD_TIMEOUT_MS = 15_000;

export type MemberData = { member: UserDoc | null; membership: MembershipDoc | null };

export type Change = {
  /** Names the save, so the right button shows as busy. */
  key: string;
  write: () => Promise<void>;
  /** Whether the reloaded member shows the change. A save can go through even though its answer got lost. */
  done: (now: MemberData) => boolean;
  /** What did not happen, e.g. "Couldn't save the payment." */
  failed: string;
  /** Error messages from the data layer that mean the member changed since the page loaded, and what to say instead. */
  known?: Record<string, string>;
};
/** `outdated`: the exec was looking at old data, so the question they answered no longer applies. */
export type Outcome = { ok: true } | { ok: false; text: string; outdated: boolean };

/** One member with this year's payment, and the only way the page changes them: save, then read them again. */
export function useMember(uid: string) {
  const year = membershipYear(serverDate());
  const [state, setState] = useState<{ uid: string; data: MemberData | null; failed: boolean }>({ uid, data: null, failed: false });
  const latest = useRef(0);
  const { busy, run } = useSaving();

  const load = useCallback(async (): Promise<MemberData | null> => {
    const mine = ++latest.current;
    try {
      const [member, membership] = await withTimeout(
        Promise.all([getUser(uid), getMembership(uid, year)]),
        LOAD_TIMEOUT_MS,
        () => new Error('Loading the member took too long'),
      );
      if (mine === latest.current) setState({ uid, data: { member, membership }, failed: false });
      return { member, membership };
    } catch (e) {
      reportFailure('memberLoad', e);
      if (mine === latest.current) setState((s) => ({ uid, data: s.uid === uid ? s.data : null, failed: true }));
      return null;
    }
  }, [uid, year]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  /** Null if another save was still running. */
  const change = ({ key, write, done, failed, known }: Change): Promise<Outcome | null> =>
    run<Outcome>(key, async () => {
      try {
        await write();
        await load();
        return { ok: true };
      } catch (e) {
        const now = await load();
        const text = known?.[e instanceof Error ? e.message : ''];
        if (text) return { ok: false, text, outdated: true };
        if (now && done(now)) return { ok: true };
        reportFailure('memberSave', e);
        return { ok: false, text: saveErrorText(e, failed, now !== null), outdated: false };
      }
    });

  const current = state.uid === uid ? state : { data: null, failed: false };
  return { data: current.data, failed: current.failed, year, busy, reload: load, change };
}

export type ChangeMember = ReturnType<typeof useMember>['change'];

/** What every section of the member page gets. */
export type SectionProps = {
  uid: string;
  member: UserDoc;
  exec: { uid: string; name: string; owner: boolean; undoAny: boolean };
  busy: string | null;
  change: ChangeMember;
  /** Tell the exec how it went, at the top of the page. */
  onNote: (note: Note | null) => void;
};
export type Note = { tone: 'success' | 'warn' | 'error'; text: string };
