import { createUserWithEmailAndPassword, deleteUser, sendEmailVerification, type User } from 'firebase/auth';
import { doc, getDocFromServer, serverTimestamp, setDoc } from 'firebase/firestore';
import { normalizeEmail } from '@/domain/email';
import { withTimeout } from '@/domain/timeout';
import { auth, db } from '@/firebase';
import { reportFailure } from '@/report/reportFailure';
import { uploadPhoto } from './photos';
import { saveNow, SaveTimeoutError } from './saving';
import { whileSigningUp } from '@/auth/signingUp';

export { SAVE_TIMEOUT_CODE, SaveTimeoutError } from './saving';

/** `photo` is null when the member will add one later. */
export type ProfileInput = { uid: string; name: string; email: string; photo: Blob | null };
export type CreateAccountInput = { name: string; email: string; password: string; photo: Blob | null };

/** On bad booth Wi-Fi, give up on saving the profile after this long instead of hanging for minutes. */
export const SAVE_PROFILE_TIMEOUT_MS = 30_000;
/** Then how long to spend finding out whether it was saved after all. */
export const CHECK_PROFILE_TIMEOUT_MS = 10_000;

export const SIGN_UP_LIMIT_CODE = 'app/sign-up-limit';

type Attempt = { gaveUp: boolean; write: Promise<void> | null };

/**
 * Upload the selfie, if there is one, and write users/{uid}, giving up after 30 s with a SaveTimeoutError. If the write was already
 * on its way by then, first asks the server whether it arrived, and succeeds if it did. `mayHaveSaved` on the error
 * says nobody could tell. Shared by sign-up and "Finish setting up".
 */
export async function saveProfile(input: ProfileInput): Promise<void> {
  const attempt: Attempt = { gaveUp: false, write: null };
  try {
    await withTimeout(writeProfile(input, attempt), SAVE_PROFILE_TIMEOUT_MS, () => {
      attempt.gaveUp = true;
      return new SaveTimeoutError();
    });
  } catch (e) {
    if (!attempt.gaveUp || !attempt.write) throw e;
    const found = await findProfile(input.uid, attempt.write);
    if (found !== 'saved') throw new SaveTimeoutError(found === 'unknown');
  }
}

async function writeProfile(input: ProfileInput, attempt: Attempt): Promise<void> {
  const name = input.name.trim();
  const pendingPhotoPath = input.photo ? await uploadPhoto(input.uid, input.photo) : null;
  // The caller was told this failed and may have removed the account: don't write a profile for it now.
  if (attempt.gaveUp) return;
  attempt.write = setDoc(doc(db, 'users', input.uid), {
    name,
    searchName: name.toLowerCase(),
    email: normalizeEmail(input.email),
    role: 'member',
    photoPath: null,
    pendingPhotoPath,
    createdAt: serverTimestamp(),
  });
  await attempt.write;
}

/** What became of a profile write that took too long. */
async function findProfile(uid: string, write: Promise<void>): Promise<'saved' | 'missing' | 'unknown'> {
  const answered = write.then(() => 'saved' as const, () => 'missing' as const);
  const asked = (async () => {
    const snap = await getDocFromServer(doc(db, 'users', uid));
    // Our own unsent write shows up in the result as if it were saved, so that proves nothing: wait for its answer.
    if (snap.metadata.hasPendingWrites) return answered;
    return snap.exists() ? ('saved' as const) : ('missing' as const);
  })();
  return withTimeout(Promise.race([answered, asked]), CHECK_PROFILE_TIMEOUT_MS, () => new SaveTimeoutError()).catch(() => 'unknown' as const);
}

/** Ask Firebase to email the confirmation link. Never fails: the card has a "Resend email" button. */
export async function sendVerification(user: User): Promise<void> {
  try {
    await sendEmailVerification(user);
  } catch (e) {
    reportFailure('verificationEmail', e);
  }
}

/**
 * Firebase lets one internet address make 100 accounts an hour, and everyone on the campus Wi-Fi may share one
 * (docs/LAUNCH.md, Booth rehearsal). Waiting a minute, as the usual message says, would not help them.
 */
function explainSignUpLimit(e: unknown): never {
  const code = (e as { code?: string } | null)?.code;
  if (code !== 'auth/too-many-requests' && code !== 'auth/quota-exceeded') throw e;
  throw Object.assign(new Error('Too many accounts made from one address'), { code: SIGN_UP_LIMIT_CODE });
}

export function createAccount({ name, email, password, photo }: CreateAccountInput): Promise<void> {
  return whileSigningUp(async () => {
    const cleanEmail = normalizeEmail(email);
    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password).catch(explainSignUpLimit);
    try {
      await saveProfile({ uid: cred.user.uid, name, email: cleanEmail, photo });
    } catch (e) {
      // The profile may be there or still arrive. Keep the account: without a profile it goes to "Finish setting up".
      // The account stays, so it gets its email. Not waited for: the connection is bad and the form is waiting.
      if (e instanceof SaveTimeoutError && e.mayHaveSaved) {
        void sendVerification(cred.user);
        throw e;
      }
      // Don't strand a half-made account: remove it so the student can just tap the button again.
      try {
        await deleteUser(auth.currentUser ?? cred.user);
      } catch (delErr) {
        reportFailure('removePartialAccount', delErr);
      }
      throw e;
    }
    // The account is complete; a failed verification email must not undo it.
    await sendVerification(cred.user);
  });
}

export { authErrorMessage } from '@/auth/errorMessages';

/** Upload a new selfie for exec approval. The card keeps the approved photo until then. */
export async function submitNewPhoto(uid: string, photo: Blob): Promise<void> {
  const pendingPhotoPath = await uploadPhoto(uid, photo);
  await saveNow((tx) => void tx.update(doc(db, 'users', uid), { pendingPhotoPath }));
}
