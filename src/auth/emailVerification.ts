import { sendEmailVerification } from 'firebase/auth';
import { auth } from '@/firebase';

/** True when the signed-in user has confirmed their email (or nobody is signed in). */
export function isEmailVerified(): boolean {
  return auth.currentUser?.emailVerified ?? true;
}

export async function resendVerificationEmail(): Promise<void> {
  const user = auth.currentUser;
  if (user) await sendEmailVerification(user);
}

/**
 * Re-fetch the auth user so a link clicked in another tab or app shows up. When the email is now
 * verified, force a new ID token too: the cached one says email_verified:false for up to an hour,
 * and the import claim on the server reads the token.
 */
export async function refreshEmailVerified(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  await user.reload();
  if (!user.emailVerified) return false;
  await user.getIdToken(true);
  return true;
}
