import type { Unsubscribe } from 'firebase/firestore';

export const LISTEN_RETRY_BASE_MS = 1000;
export const LISTEN_RETRY_MAX_MS = 30_000;

/**
 * A Firestore listener is dead after its first error. This starts a new one, waiting longer after each failure in
 * a row. `listen` must call `ok` for every snapshot and `fail` from its error callback.
 */
export function keepListening(listen: (ok: () => void, fail: () => void) => Unsubscribe): Unsubscribe {
  let failures = 0;
  let stopped = false;
  let unsub: Unsubscribe | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const start = () => {
    unsub = listen(
      () => {
        failures = 0;
      },
      () => {
        if (stopped) return;
        unsub?.();
        unsub = null;
        clearTimeout(timer);
        timer = setTimeout(start, Math.min(LISTEN_RETRY_BASE_MS * 2 ** failures, LISTEN_RETRY_MAX_MS));
        failures++;
      },
    );
  };
  start();
  return () => {
    stopped = true;
    clearTimeout(timer);
    unsub?.();
  };
}
