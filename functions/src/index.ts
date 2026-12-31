import { initializeApp } from 'firebase-admin/app';
import { getAuth, type UserRecord } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { write } from 'firebase-functions/logger';
import { limiter, logEntry, readReport } from './failureReport';
import { membershipYear } from './membershipYear';

initializeApp();

const REGION = 'northamerica-northeast2';

/**
 * Per-function ceiling on running instances. The budget alert only sends an email; this is what limits the
 * compute a flood of calls can run up (getServerTime needs no sign-in).
 * These are 2nd gen functions with 1 CPU, so one instance takes 80 calls at once by default: 3 instances are
 * 240 calls in flight per function. Opening a card makes one short call to each, so that covers all of the club's
 * roughly 150 members opening their cards at the door in the same second, with room to grow. Lowering CPU below 1
 * would cut concurrency to 1 and make this far too small.
 */
const MAX_INSTANCES = 3;
const OPTIONS = { region: REGION, maxInstances: MAX_INSTANCES };

type ClaimResult = {
  claimed: boolean;
  reason?: 'not-verified' | 'not-on-list' | 'already-claimed';
};

/** Server clock for the card's anti-screenshot clock. */
export const getServerTime = onCall(OPTIONS, () => ({ now: Date.now() }));

/**
 * For execs: whether this account has confirmed the email on its profile, the one the app looks up on the paid list.
 * Read from Firebase Auth each time and stored nowhere. A confirmed address that isn't the profile's doesn't count:
 * someone can sign up with another person's email, then change their sign-in email to their own and confirm that.
 */
export const isEmailConfirmed = onCall(OPTIONS, async (req): Promise<{ confirmed: boolean }> => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const db = getFirestore();
  const role = (await db.doc(`users/${req.auth.uid}`).get()).data()?.role;
  if (role !== 'exec' && role !== 'owner') throw new HttpsError('permission-denied', 'Only execs can check this.');
  const uid: unknown = req.data?.uid;
  if (typeof uid !== 'string' || !uid || uid.length > 128) throw new HttpsError('invalid-argument', 'Not a member id.');
  let account: UserRecord;
  try {
    account = await getAuth().getUser(uid);
  } catch (e) {
    if ((e as { code?: string }).code === 'auth/user-not-found') throw new HttpsError('not-found', 'No such account.');
    throw e;
  }
  const profile = (await db.doc(`users/${uid}`).get()).data();
  const email = account.email?.trim().toLowerCase();
  return { confirmed: account.emailVerified && !!email && email === String(profile?.email ?? '').trim().toLowerCase() };
});

const mayReport = limiter(30, 60_000);

/**
 * Writes a failure on someone's phone to the log, in the form Google's Error Reporting picks up and emails about.
 * No sign-in needed, because joining and signing in can fail too. Anyone can call it, so it takes one fixed shape and
 * runs as a single instance that logs at most 30 reports a minute. It never logs who called.
 * App Check stays off here even if OPTIONS turns it on, or a problem with App Check itself could never be reported.
 */
export const reportFailure = onCall({ ...OPTIONS, maxInstances: 1, enforceAppCheck: false }, (req) => {
  const report = readReport(req.data);
  if (!report) throw new HttpsError('invalid-argument', 'Not a failure report.');
  if (!mayReport(Date.now())) throw new HttpsError('resource-exhausted', 'Too many reports. Try again later.');
  write({ severity: 'ERROR', ...logEntry(report, req.rawRequest.get('user-agent') ?? '') });
});

/**
 * Activates the caller if their verified token email is on this year's imported paid list. The entry is marked
 * claimed even if the member has already paid another way, so nobody else can be matched to it later. An exec's
 * "Undo payment" stands: once a payment was undone, only an exec can record a new one. A first membership comes with a
 * member number, taken from counters/members as the app does it (src/data/memberships.ts).
 */
export const claimImportedMembership = onCall(OPTIONS, async (req): Promise<ClaimResult> => {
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
  const userRef = db.doc(`users/${uid}`);
  const counterRef = db.doc('counters/members');

  return db.runTransaction(async (tx): Promise<ClaimResult> => {
    const [imp, existing] = await Promise.all([tx.get(importRef), tx.get(membershipRef)]);
    const entry = imp.data();
    const onList = entry?.year === year;
    const claimedBy: string | null = entry?.claimedBy ?? null;

    if (existing.exists) {
      if (existing.data()?.voidedAt != null) return { claimed: false, reason: 'already-claimed' };
      if (onList && claimedBy === null) tx.update(importRef, { claimedBy: uid });
      return { claimed: true };
    }
    if (!onList) return { claimed: false, reason: 'not-on-list' };
    if (claimedBy !== null && claimedBy !== uid) return { claimed: false, reason: 'already-claimed' };

    const importedBy: string | null = entry?.importedBy ?? null;
    const [importer, user] = await Promise.all([importedBy ? tx.get(db.doc(`users/${importedBy}`)) : null, tx.get(userRef)]);
    // Without a profile there is nowhere to keep a number. The app asks for the profile before it shows a card.
    const needsNumber = user.exists && (user.data()?.memberNo ?? null) === null;
    const memberNo: number | null = needsNumber ? ((await tx.get(counterRef)).data()?.next ?? 1) : null;
    tx.set(membershipRef, {
      uid,
      year,
      method: 'imported',
      markedBy: importedBy,
      markedByName: importer?.data()?.name ?? null,
      paidAt: FieldValue.serverTimestamp(),
      voidedAt: null,
      voidedBy: null,
    });
    tx.update(importRef, { claimedBy: uid });
    if (memberNo !== null) {
      tx.update(userRef, { memberNo });
      tx.set(counterRef, { next: memberNo + 1, lastUid: uid });
    }
    return { claimed: true };
  });
});
