import { createUserWithEmailAndPassword, deleteUser, sendEmailVerification } from 'firebase/auth';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { normalizeEmail } from '@/domain/email';
import { auth, db } from '@/firebase';
import { uploadPhoto } from './photos';
import { whileSigningUp } from '@/auth/signingUp';

export type CreateAccountInput = { name: string; email: string; password: string; photo: Blob };

/** Upload the selfie and write users/{uid}. Shared by sign-up and "Finish setting up". */
export async function saveProfile(input: { uid: string; name: string; email: string; photo: Blob }): Promise<void> {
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

const MESSAGES: Record<string, string> = {
  'auth/email-already-in-use': 'An account with this email already exists. Sign in instead.',
  'auth/weak-password': 'Use at least 8 characters.',
  'auth/invalid-email': 'That email address does not look right.',
  'auth/network-request-failed': 'No connection. Check your internet and try again.',
  'auth/invalid-credential': 'Wrong email or password.',
  'auth/wrong-password': 'Wrong email or password.',
  'auth/user-not-found': 'Wrong email or password.',
  'auth/too-many-requests': 'Too many tries. Wait a minute and try again.',
};

export function authErrorMessage(e: unknown): string {
  const code = (e as { code?: string } | null)?.code;
  return (code && MESSAGES[code]) || 'Something went wrong. Please try again.';
}

/** Upload a new selfie for exec approval. The card keeps the approved photo until then. */
export async function submitNewPhoto(uid: string, photo: Blob): Promise<void> {
  const pendingPhotoPath = await uploadPhoto(uid, photo);
  await updateDoc(doc(db, 'users', uid), { pendingPhotoPath });
}
