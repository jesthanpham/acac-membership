import type { CardSnapshot } from '@/card/cardSnapshot';
import { encodeMemberQr } from '@/domain/qr';
import type { Session } from './useSession';

/**
 * Which route groups a session may see. Pure so the gate is easy to test.
 * `savedCard` is the card snapshot on this device (null if none): while the profile is still loading
 * (cold start offline, on weak Wi-Fi, or a page reload), a saved card for this same uid is shown at once,
 * and if it was an exec's card the exec pages stay too, so a reloaded exec page is not redirected away.
 * The live profile then decides; the data itself is guarded by the security rules, not by this.
 */
export function gateFor(
  session: Pick<Session, 'status' | 'user' | 'uid'>,
  signingUp: boolean,
  savedCard: Pick<CardSnapshot, 'qrValue' | 'exec'> | null = null,
) {
  const { status, uid } = session;
  const role: string | undefined = session.user?.role;
  const isExec = role === 'exec' || role === 'owner'; // an owner can do everything an exec can
  const offlineCard = status === 'loading' && !!uid && savedCard?.qrValue === encodeMemberQr(uid);
  return {
    // (auth) stays mounted while loading so the sign-up screen survives createAccount.
    auth: !offlineCard && (status === 'signed-out' || status === 'loading'),
    member: status === 'signed-in' || offlineCard,
    exec: (status === 'signed-in' && isExec) || (offlineCard && savedCard?.exec === true),
    setup: status === 'needs-profile',
    spinner: status === 'loading' && !signingUp && !offlineCard,
    serverError: status === 'error',
  };
}
