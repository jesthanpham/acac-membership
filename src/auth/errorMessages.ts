/** Human text for Firebase errors (and our own coded errors). Pure, so screens can use it without Firebase. */
const MESSAGES: Record<string, string> = {
  'auth/email-already-in-use': 'An account with this email already exists. Sign in instead.',
  'auth/weak-password': 'Use at least 8 characters.',
  'auth/invalid-email': 'That email address does not look right.',
  'auth/network-request-failed': 'No connection. Check your internet and try again.',
  'auth/invalid-credential': 'Wrong email or password.',
  'auth/wrong-password': 'Wrong email or password.',
  'auth/user-not-found': 'Wrong email or password.',
  'auth/too-many-requests': 'Too many tries. Wait a minute and try again.',
  'app/save-timeout': 'No connection. Move closer to the Wi-Fi and try again.',
};

export function authErrorMessage(e: unknown): string {
  const code = (e as { code?: string } | null)?.code;
  return (code && MESSAGES[code]) || 'Something went wrong. Please try again.';
}
