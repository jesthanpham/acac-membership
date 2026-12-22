import { useCallback, useEffect, useRef, useState } from 'react';
import { isEmailVerified, refreshEmailVerified, resendVerificationEmail } from '@/auth/emailVerification';
import { authErrorMessage } from '@/auth/errorMessages';
import { useOnResume } from '@/ui/useOnResume';

export const RESEND_WAIT_MS = 60_000;

/**
 * Whether the member has confirmed their email, and a way to send the message again (once a minute). The link is
 * opened in a mail app or another tab, so this looks again on open and each time the app comes back.
 */
export function useEmailVerification(uid: string | null) {
  const [confirmed, setConfirmed] = useState(false);
  const verified = confirmed || isEmailVerified();

  const recheck = useCallback(() => {
    if (!uid || verified) return;
    refreshEmailVerified()
      .then((ok) => ok && setConfirmed(true))
      .catch((e) => console.warn('could not refresh the email status', e));
  }, [uid, verified]);
  useEffect(recheck, [recheck]);
  useOnResume(recheck);

  const [state, setState] = useState<{ sent: boolean; error: string | null; waiting: boolean }>({ sent: false, error: null, waiting: false });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const resend = async () => {
    if (state.waiting) return;
    setState({ sent: false, error: null, waiting: true });
    try {
      await resendVerificationEmail();
      setState({ sent: true, error: null, waiting: true });
      timer.current = setTimeout(() => setState((s) => ({ ...s, waiting: false })), RESEND_WAIT_MS);
    } catch (e) {
      setState({ sent: false, error: authErrorMessage(e, "Couldn't send the email. Try again."), waiting: false });
    }
  };
  return { verified, resend, ...state };
}
