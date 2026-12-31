import { useEffect } from 'react';
import { refreshEmailVerified } from '@/auth/emailVerification';
import { claimedFor, claiming, useClaimRetry } from '@/card/claimState';
import { claimImport, type ClaimResult } from '@/data/memberships';
import { reportFailure } from '@/report/reportFailure';
import type { MembershipDoc } from '@/types';

/**
 * The imported paid list may already cover this member. Asks on each server-confirmed answer that says they are
 * not active, and again every minute and on return to the app, since an exec may add them while they wait.
 * - `confirmed`: their memberships as the server last confirmed them, or null
 * - `verified`: the list is matched by email, so there is no point asking before it is confirmed
 */
export function useImportClaim({ uid, active, confirmed, verified }: { uid: string | null; active: boolean; confirmed: MembershipDoc[] | null; verified: boolean }): void {
  const waiting = verified && !active && confirmed !== null;
  const retries = useClaimRetry(uid, waiting);
  useEffect(() => {
    if (!uid || !waiting || claimedFor.has(uid) || claiming.has(uid)) return;
    claiming.add(uid);
    claimImport()
      .then(async (res) => {
        // The sign-in token can still say "not confirmed" for up to an hour, also after the page was reloaded. Get a new
        // one and ask again now: until the claim goes through, the card of someone who has paid says to pay.
        const stale = (r: ClaimResult) => !r.claimed && r.reason === 'not-verified';
        if (stale(res) && (!(await refreshEmailVerified()) || stale(await claimImport()))) return;
        claimedFor.add(uid);
      })
      .catch((e) => reportFailure('claimImport', e))
      .finally(() => claiming.delete(uid));
  }, [uid, waiting, confirmed, retries]);
}
