import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { membershipYear } from './membershipYear';

initializeApp();

const REGION = 'northamerica-northeast2';

type ClaimResult = {
  claimed: boolean;
  reason?: 'not-verified' | 'not-on-list' | 'already-claimed';
};

/** Server clock for the card's anti-screenshot clock. */
export const getServerTime = onCall({ region: REGION }, () => ({ now: Date.now() }));

/** Activates the caller if their verified token email is on this year's imported paid list. */
export const claimImportedMembership = onCall({ region: REGION }, async (req): Promise<ClaimResult> => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const uid = req.auth.uid;
  const email = (req.auth.token.email ?? '').trim().toLowerCase();
  if (!email || req.auth.token.email_verified !== true) {
    return { claimed: false, reason: 'not-verified' };
  }

  const year = membershipYear(new Date());
  const db = getFirestore();
  const importRef = db.doc(`importedMembers/${email}`);
  const membershipRef = db.doc(`memberships/${year}_${uid}`);

  return db.runTransaction(async (tx): Promise<ClaimResult> => {
    const [imp, existing] = await Promise.all([tx.get(importRef), tx.get(membershipRef)]);
    if (existing.exists) return { claimed: true };
    const data = imp.data();
    if (!imp.exists || data?.year !== year) return { claimed: false, reason: 'not-on-list' };
    if (data.claimedBy != null && data.claimedBy !== uid) {
      return { claimed: false, reason: 'already-claimed' };
    }
    tx.set(membershipRef, {
      uid,
      year,
      method: 'imported',
      markedBy: null,
      paidAt: FieldValue.serverTimestamp(),
    });
    tx.update(importRef, { claimedBy: uid });
    return { claimed: true };
  });
});
