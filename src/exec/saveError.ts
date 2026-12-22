import { SaveTimeoutError } from '@/data/saving';
import { NO_SERVER_TIME } from '@/domain/serverClock';

/** The connection dropped mid-save and the page could not be reloaded to find out what happened. */
export const UNSURE = "No connection, so we can't tell if that was saved. Reload the page before you try again.";

const isTimeout = (e: unknown) => e instanceof SaveTimeoutError;

/**
 * What to tell an exec after a failed save. `failed` says what did not happen ("Couldn't save the payment.").
 * - `checked`: the page has been reloaded since, so what it shows is the truth
 */
export function saveErrorText(e: unknown, failed: string, checked: boolean): string {
  if (isTimeout(e)) return (e as SaveTimeoutError).mayHaveSaved && !checked ? UNSURE : `${failed} Check your connection and try again.`;
  if (e instanceof Error && e.message === NO_SERVER_TIME) return NO_SERVER_TIME;
  if ((e as { code?: string } | null)?.code === 'permission-denied') return `${failed} Your account isn't allowed to do that.`;
  return `${failed} Try again.`;
}
