import type { Unsubscribe } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { reportFailure } from '../report/reportFailure';
import { keepListening } from './keepListening';

/** With no answer at all for this long, treat it as offline. */
export const NO_ANSWER_MS = 10_000;
/** Data already in memory shows first and the server's answer follows; only a longer wait means offline. */
export const CACHE_GRACE_MS = 2_000;

type State<T> = {
  key: string;
  /** Null until there is something to show, or when the server says the document doesn't exist. */
  data: T | null;
  from: 'nowhere' | 'cache' | 'server';
  failed: boolean;
};

export type Live<T> = Omit<State<T>, 'key'> & {
  /** What is shown may be out of date, or nothing came at all. Firestore reports no error for a lost connection. */
  offline: boolean;
};

/**
 * Start a listener. Call `next` for every snapshot, with null for "nothing there" (an empty list or a missing
 * document), and `fail` from the error callback. Must ask for metadata changes, or a list that was loaded never
 * says that it went offline.
 */
export type Listen<T> = (key: string, next: (data: T | null, fromCache: boolean) => void, fail: (e: unknown) => void) => Unsubscribe;

/** One live query or document. After an error it keeps trying, and the last data stays. `listen` must not change. */
export function useLive<T>(key: string, listen: Listen<T>): Live<T> {
  const [stored, setState] = useState<State<T>>({ key, data: null, from: 'nowhere', failed: false });
  const state: State<T> = stored.key === key ? stored : { key, data: null, from: 'nowhere', failed: false };

  useEffect(() => {
    const change = (next: (old: State<T>) => Omit<State<T>, 'key'>) =>
      setState((s) => ({ key, ...next(s.key === key ? s : { key, data: null, from: 'nowhere', failed: false }) }));
    return keepListening((ok, fail) =>
      listen(
        key,
        (data, fromCache) => {
          ok();
          change((old) => {
            if (!fromCache) return { data, from: 'server', failed: false };
            // Nothing in the cache doesn't mean there is nothing: keep what was there.
            return data === null ? { data: old.data, from: 'cache', failed: old.failed } : { data, from: 'cache', failed: false };
          });
        },
        (e) => {
          reportFailure('liveData', e);
          change((old) => ({ ...old, failed: true }));
          fail();
        },
      ),
    );
  }, [key, listen]);

  // Once late, it stays offline until the server answers.
  const [lateKey, setLateKey] = useState<string | null>(null);
  const { from } = state;
  if (lateKey !== null && (from === 'server' || lateKey !== key)) setLateKey(null);
  useEffect(() => {
    if (from === 'server') return;
    const t = setTimeout(() => setLateKey(key), from === 'cache' ? CACHE_GRACE_MS : NO_ANSWER_MS);
    return () => clearTimeout(t);
  }, [key, from]);

  return { data: state.data, from, failed: state.failed, offline: from !== 'server' && lateKey === key };
}
