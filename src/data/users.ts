import { createUserWithEmailAndPassword, deleteUser, sendEmailVerification } from 'firebase/auth';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { normalizeEmail } from '@/domain/email';
import { withTimeout } from '@/domain/timeout';
import { auth, db } from '@/firebase';
import { uploadPhoto } from './photos';
import { whileSigningUp } from '@/auth/signingUp';

export type CreateAccountInput = { name: string; email: string; password: string; photo: Blob };

/** On bad booth Wi-Fi, give up on saving the profile after this long instead of hanging for minutes. */
export const SAVE_PROFILE_TIMEOUT_MS = 30_000;
export const SAVE_TIMEOUT_CODE = 'app/save-timeout';

/**
 * Upload the selfie and write users/{uid}, giving up after 30 s with a "No connection" error.
 * Shared by sign-up and "Finish setting up".
 */
export function saveProfile(input: { uid: string; name: string; email: string; photo: Blob }): Promise<void> {
  return withTimeout(writeProfile(input), SAVE_PROFILE_TIMEOUT_MS, () =>
    Object.assign(new Error('No connection. Move closer to the Wi-Fi and try again.'), { code: SAVE_TIMEOUT_CODE }),
  );
}

async function writeProfile(input: { uid: string; name: string; email: string; photo: Blob }): Promise<void> {
  const name = input.name.trim();
  const pendingPhotoPath = await uploadPhoto(input.uid, input.photo);
  await setDoc(doc(db, 'users', input.uid), {
    name,
    searchName: name.toLowerCase(),
    email: normalizeEmail(input.email),
    role: 'member',
    photoPath: null,
    pendingPhotoPath,
    createdAt: serverTimestamp(),
  });
}

export function createAccount({ name, email, password, photo }: CreateAccountInput): Promise<void> {
  return whileSigningUp(async () => {
    const cleanEmail = normalizeEmail(email);
    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    try {
      await saveProfile({ uid: cred.user.uid, name, email: cleanEmail, photo });
    } catch (e) {
      // Don't strand a half-made account: remove it so the student can just tap Create account again.
      try {
        await deleteUser(auth.currentUser ?? cred.user);
      } catch (delErr) {
        console.warn('could not remove partial account', delErr);
      }
      throw e;
    }
    // The account is complete; a failed verification email must not undo it.
    try {
      await sendEmailVerification(cred.user);
    } catch (e) {
      console.warn('sendEmailVerification failed', e);
    }
  });
}

export { authErrorMessage } from '@/auth/errorMessages';

/** Upload a new selfie for exec approval. The card keeps the approved photo until then. */
export async function submitNewPhoto(uid: string, photo: Blob): Promise<void> {
  const pendingPhotoPath = await uploadPhoto(uid, photo);
  await updateDoc(doc(db, 'users', uid), { pendingPhotoPath });
}
