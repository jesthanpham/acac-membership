import { useCallback, useEffect, useRef, useState } from 'react';
import { isEmailVerified, refreshEmailVerified, resendVerificationEmail } from '@/auth/emailVerification';
import { authErrorMessage } from '@/auth/errorMessages';
import { reportFailure } from '@/report/reportFailure';
import { useOnResume } from '@/ui/useOnResume';

export const RESEND_WAIT_MS = 60_000;
/** How often an open card asks again. The link may be clicked on another device, which never brings this page back to the front. */
export const RECHECK_MS = 20_000;

/**
 * Whether the member has confirmed their email, and a way to send the message again (once a minute). The link is
 * opened in a mail app or another tab, so this looks again on open, each time the app comes back, and every
 * 20 seconds while the card stays open and in view.
 */
export function useEmailVerification(uid: string | null) {
  const [confirmed, setConfirmed] = useState(false);
  const verified = confirmed || isEmailVerified();

  const recheck = useCallback(() => {
    if (!uid || verified) return;
    refreshEmailVerified()
      .then((ok) => ok && setConfirmed(true))
      .catch((e) => reportFailure('emailStatus', e));
  }, [uid, verified]);
  useEffect(recheck, [recheck]);
  useOnResume(recheck);
  useEffect(() => {
    if (!uid || verified) return;
    const t = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') recheck();
    }, RECHECK_MS);
    return () => clearInterval(t);
  }, [uid, verified, recheck]);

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
      reportFailure('resendEmail', e);
      setState({ sent: false, error: authErrorMessage(e, "Couldn't send the email. Try again."), waiting: false });
    }
  };
  return { verified, resend, ...state };
}
