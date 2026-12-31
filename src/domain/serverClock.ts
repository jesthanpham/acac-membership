import { reportFailure } from '../report/reportFailure';
import { clockOffset, serverNow } from './clock';
import { withTimeout } from './timeout';

/** The offset assumes the server answered halfway. A slower answer (say, the phone slept meanwhile) is no use. */
const MAX_ROUND_TRIP_MS = 20_000;
/** How long a save waits to find out the time before it gives up. */
export const SERVER_TIME_WAIT_MS = 8_000;

/** Thrown before a save that depends on the date, when the server can't say what the date is. Can be shown as it is. */
export const NO_SERVER_TIME = "Couldn't check the time with the server, so nothing was saved. Check your connection and try again.";

let offsetMs: number | null = null;
let asking: Promise<number> | null = null;
const listeners = new Set<() => void>();

/** Server minus device clock, in ms. */
export function setServerOffset(ms: number): void {
  offsetMs = ms;
  listeners.forEach((l) => l());
}

/** Null until the server has answered once. */
export function serverOffset(): number | null {
  return offsetMs;
}

export function hasServerOffset(): boolean {
  return offsetMs !== null;
}

/** Calls `cb` each time the offset is set. Returns a function that stops it. */
export function onServerOffset(cb: () => void): () => void {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

/** The time by the server's clock; the device's own time until the server has answered once. */
export function serverDate(): Date {
  return serverNow(offsetMs ?? 0);
}

async function ask(fetchServerMs: () => Promise<number>): Promise<number> {
  const tooSlow = () => new Error('slow answer');
  const sentAt = Date.now();
  const serverMs = await withTimeout(fetchServerMs(), MAX_ROUND_TRIP_MS, tooSlow);
  const receivedAt = Date.now();
  if (receivedAt - sentAt > MAX_ROUND_TRIP_MS || receivedAt < sentAt) throw tooSlow();
  const offset = clockOffset(serverMs, sentAt, receivedAt);
  setServerOffset(offset);
  return offset;
}

/** Ask the server for the time and set the offset. Anyone who asks while a question is out shares its answer. */
export function askServerTime(fetchServerMs: () => Promise<number>): Promise<number> {
  if (!asking) {
    const mine = ask(fetchServerMs).finally(() => {
      if (asking === mine) asking = null;
    });
    asking = mine;
  }
  return asking;
}

/** Resolves once the server's time is known, asking for it if need be. Throws NO_SERVER_TIME if it can't be had soon. */
export async function needServerTime(fetchServerMs: () => Promise<number>): Promise<void> {
  if (offsetMs !== null) return;
  try {
    await withTimeout(askServerTime(fetchServerMs), SERVER_TIME_WAIT_MS, () => new Error('slow answer'));
  } catch (e) {
    reportFailure('serverTime', e);
    throw new Error(NO_SERVER_TIME);
  }
}

/** For tests. */
export function resetServerOffset(): void {
  offsetMs = null;
  asking = null;
}
