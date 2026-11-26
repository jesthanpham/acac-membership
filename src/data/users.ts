import { createUserWithEmailAndPassword, sendEmailVerification } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { normalizeEmail } from '@/domain/email';
import { auth, db } from '@/firebase';
import { claimImport } from './memberships';
import { uploadPhoto } from './photos';

export type CreateAccountInput = { name: string; email: string; password: string; photo: Blob };

export async function createAccount({ name, email, password, photo }: CreateAccountInput): Promise<void> {
  const cleanEmail = normalizeEmail(email);
  const cleanName = name.trim();
  const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
  const uid = cred.user.uid;
  const pendingPhotoPath = await uploadPhoto(uid, photo);
  await setDoc(doc(db, 'users', uid), {
    name: cleanName,
    searchName: cleanName.toLowerCase(),
    email: cleanEmail,
    role: 'member',
    photoPath: null,
    pendingPhotoPath,
    createdAt: serverTimestamp(),
  });
  await sendEmailVerification(cred.user);
  try {
    await claimImport();
  } catch (e) {
    console.warn('claimImport failed after sign-up', e);
  }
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
