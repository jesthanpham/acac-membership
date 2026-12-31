import { describeFailure, isExpected, type FailureReport } from './describeFailure';

/** Reports not sent yet. Failures and a bad connection come together, so they wait here, through a reload too. */
export const OUTBOX_KEY = 'acac.failures.v1';
const MAX_WAITING = 10;
/** The same failure again within this long adds nothing. */
export const REPEAT_MS = 10 * 60_000;
/** Something that fails in a loop must not flood the log. */
export const MAX_PER_LOAD = 20;

/** Resolves once the report is delivered, or can never be. Rejects to try again later. */
export type SendReport = (report: FailureReport) => Promise<unknown>;

let send: SendReport | null = null;
let sending = false;
let made = 0;
const lastAt = new Map<string, number>();

export function setSender(sender: SendReport): void {
  send = sender;
}

function readOutbox(): FailureReport[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? '[]');
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function writeOutbox(reports: FailureReport[]): void {
  try {
    if (reports.length) localStorage.setItem(OUTBOX_KEY, JSON.stringify(reports));
    else localStorage.removeItem(OUTBOX_KEY);
  } catch {
    // Private mode or full: the report is lost, which must not become a failure of its own.
  }
}

/** Send what is waiting. Does nothing until there is a sender. */
export async function sendWaiting(): Promise<void> {
  if (sending || !send) return;
  sending = true;
  try {
    // Counted, so a phone that won't save the shorter list can't send the same report for ever.
    for (let i = 0; i < MAX_WAITING; i++) {
      const next = readOutbox()[0];
      if (!next) return;
      await send(next);
      writeOutbox(readOutbox().slice(1));
    }
  } catch {
    // Still no connection. Tried again with the next report, when the phone is back online, or at the next start.
  } finally {
    sending = false;
  }
}

/**
 * Something failed that whoever runs the app should hear about. `where` is one fixed word for the place in the code; never put
 * anything about a person in it. The report leaves out names, emails and ids, and a person's own slips and a phone
 * with no connection are not reported at all. Never throws.
 */
export function reportFailure(where: string, e: unknown): void {
  console.warn(`${where} failed`, e);
  try {
    if (typeof window === 'undefined' || !window.location) return; // not a browser
    if (isExpected(e) || navigator.onLine === false) return;
    const now = new Date();
    const report = describeFailure(where, e, window.location.pathname, now);
    const key = `${where} ${report.kind} ${report.message}`;
    if (made >= MAX_PER_LOAD || now.getTime() - (lastAt.get(key) ?? -Infinity) < REPEAT_MS) return;
    made++;
    lastAt.set(key, now.getTime());
    const waiting = readOutbox();
    if (waiting.length < MAX_WAITING) writeOutbox([...waiting, report]);
    void sendWaiting();
  } catch {
    // Reporting must never break what the person was doing.
  }
}
