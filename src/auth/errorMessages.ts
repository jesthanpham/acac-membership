/** Human text for Firebase errors (and our own coded errors). Pure, so screens can use it without Firebase. */
const MESSAGES: Record<string, string> = {
  'auth/email-already-in-use': 'An account with this email already exists. Sign in instead.',
  'auth/weak-password': 'Use at least 8 characters.',
  'auth/invalid-email': "That doesn't look like an email address.",
  'auth/network-request-failed': 'No connection. Check your internet and try again.',
  'auth/invalid-credential': 'Wrong email or password.',
  'auth/wrong-password': 'Wrong email or password.',
  'auth/user-not-found': 'Wrong email or password.',
  'auth/user-disabled': 'This account is turned off. Ask an exec.',
  'auth/too-many-requests': 'Too many tries. Wait a minute and try again.',
  'app/sign-up-limit': 'Too many people have joined from this Wi-Fi. Turn Wi-Fi off, use mobile data, and try again.',
  'storage/retry-limit-exceeded': "Your photo didn't upload. Check your connection and try again.",
  'app/photo-limit': "You've sent a lot of photos. Try again tomorrow, or ask an exec.",
  'app/save-timeout': 'Saving took too long. Check your connection and try again.',
  'app/signed-out': 'You are signed out. Reload the page and sign in again.',
};

/** `fallback` is for errors with no text of their own: say what failed and what to do. */
export function authErrorMessage(e: unknown, fallback = "That didn't go through. Check your connection and try again."): string {
  const { code, name, message } = (e ?? {}) as { code?: string; name?: string; message?: string };
  if (name === 'PhotoFileError' && message) return message; // written to be shown
  return (code && MESSAGES[code]) || fallback;
}
