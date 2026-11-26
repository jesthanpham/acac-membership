/** Offset (server minus device) assuming the server stamped at the round-trip midpoint. */
export function clockOffset(serverMs: number, sentAt: number, receivedAt: number): number {
  return serverMs - (sentAt + receivedAt) / 2;
}

export function serverNow(offsetMs: number, deviceNow: number = Date.now()): Date {
  return new Date(deviceNow + offsetMs);
}
