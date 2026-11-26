import { httpsCallable } from 'firebase/functions';
import { functions } from '../firebase';

export type ClaimResult = {
  claimed: boolean;
  reason?: 'not-verified' | 'not-on-list' | 'already-claimed';
};

/** Server time in epoch ms, for the card's anti-screenshot clock. */
export async function fetchServerTime(): Promise<number> {
  const res = await httpsCallable<void, { now: number }>(functions, 'getServerTime')();
  return res.data.now;
}

/** Ask the server to activate the signed-in member from last year's imported paid list. */
export async function claimImport(): Promise<ClaimResult> {
  const res = await httpsCallable<void, ClaimResult>(functions, 'claimImportedMembership')();
  return res.data;
}
