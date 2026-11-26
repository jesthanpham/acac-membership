import type { Session } from './useSession';

/** Which route groups a session may see. Pure so the gate is easy to test. */
export function gateFor(session: Pick<Session, 'status' | 'user'>, signingUp: boolean) {
  const { status } = session;
  return {
    // (auth) stays mounted while loading so the sign-up screen survives createAccount.
    auth: status === 'signed-out' || status === 'loading',
    member: status === 'signed-in',
    exec: status === 'signed-in' && session.user?.role === 'exec',
    setup: status === 'needs-profile',
    spinner: status === 'loading' && !signingUp,
    serverError: status === 'error',
  };
}
