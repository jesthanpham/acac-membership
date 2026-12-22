import { serverNow } from './clock';

let offsetMs: number | null = null;

/** Server minus device clock, in ms. Set by useServerClock each time the server answers. */
export function setServerOffset(ms: number): void {
  offsetMs = ms;
}

export function hasServerOffset(): boolean {
  return offsetMs !== null;
}

/** The time by the server's clock; the device's own time until the server has answered once. */
export function serverDate(): Date {
  return serverNow(offsetMs ?? 0);
}

/** For tests. */
export function resetServerOffset(): void {
  offsetMs = null;
}
