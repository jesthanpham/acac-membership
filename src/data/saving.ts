import { runTransaction, type Transaction } from 'firebase/firestore';
import { withTimeout } from '../domain/timeout';
import { db } from '../firebase';

export const SAVE_TIMEOUT_CODE = 'app/save-timeout';
/** Longer than the door scanner's own 10 s limit, so that one still decides what the scanner shows. */
export const WRITE_TIMEOUT_MS = 15_000;

/** A write that did not finish in time. The server may still have saved it: reload before trying again. */
export class SaveTimeoutError extends Error {
  readonly code = SAVE_TIMEOUT_CODE;
  /** True if we could not find out whether it was saved. */
  readonly mayHaveSaved: boolean;
  constructor(mayHaveSaved = false) {
    super('No connection. Move closer to the Wi-Fi and try again.');
    this.name = 'SaveTimeoutError';
    this.mayHaveSaved = mayHaveSaved;
  }
}

/**
 * Run a write as a transaction, giving up with SaveTimeoutError. A plain setDoc made offline is queued and sent
 * whenever the connection returns, long after the exec was told it failed and did it again; a transaction isn't.
 */
export function saveNow<T>(write: (tx: Transaction) => Promise<T> | T): Promise<T> {
  return withTimeout(
    runTransaction(db, async (tx) => write(tx)),
    WRITE_TIMEOUT_MS,
    () => new SaveTimeoutError(true),
  );
}
