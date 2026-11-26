import { encodeMemberQr } from '@/domain/qr';
import type { Session } from './useSession';

/**
 * Which route groups a session may see. Pure so the gate is easy to test.
 * `savedCardQr` is the qrValue of the card snapshot on this device (null if none): while the profile is
 * still loading (cold start offline or on weak Wi-Fi), a saved card for this same uid is shown at once.
 */
export function gateFor(session: Pick<Session, 'status' | 'user' | 'uid'>, signingUp: boolean, savedCardQr: string | null = null) {
  const { status, uid } = session;
  const offlineCard = status === 'loading' && !!uid && savedCardQr === encodeMemberQr(uid);
  return {
    // (auth) stays mounted while loading so the sign-up screen survives createAccount.
    auth: !offlineCard && (status === 'signed-out' || status === 'loading'),
    member: status === 'signed-in' || offlineCard,
    exec: status === 'signed-in' && session.user?.role === 'exec',
    setup: status === 'needs-profile',
    spinner: status === 'loading' && !signingUp && !offlineCard,
    serverError: status === 'error',
  };
}
