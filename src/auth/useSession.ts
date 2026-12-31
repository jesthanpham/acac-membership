import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { createContext, createElement, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { clearSnapshot } from '@/card/cardSnapshot';
import { auth, db } from '@/firebase';
import { reportFailure } from '@/report/reportFailure';
import type { UserDoc } from '@/types';
import { isSigningUp, subscribeSigningUp } from './signingUp';

export type SessionStatus = 'loading' | 'signed-out' | 'signed-in' | 'needs-profile' | 'error';
export type Session = { status: SessionStatus; user: UserDoc | null; uid: string | null };

/** After the server confirms users/{uid} is missing, wait this long before declaring needs-profile. */
export const MISSING_DOC_GRACE_MS = 3000;
export const RETRY_BASE_MS = 1000;
export const RETRY_MAX_MS = 15000;

/** Every sign-out goes through here, so the saved card never outlives the session. */
export const signOutNow = () => {
  clearSnapshot();
  return signOut(auth);
};

let retryNow = () => {};

/** Read the profile again now instead of waiting for the next automatic try. Only does something after an error. */
export const retrySession = () => retryNow();

const SessionContext = createContext<Session | null>(null);

/**
 * Owns the app's one auth + profile subscription. Mounted once at the root so every screen reads the
 * same session: a screen that mounts later still sees the uid at once (a cold start offline relies on it).
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const session = useSessionSubscription();
  return createElement(SessionContext.Provider, { value: session }, children);
}

/** The current session, shared by every caller. Must be used inside <SessionProvider>. */
export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession must be used inside <SessionProvider>');
  return session;
}

function useSessionSubscription(): Session {
  const [session, setSession] = useState<Session>({ status: 'loading', user: null, uid: null });
  // The profile is only on this device so far: Firestore shows our own write before the server has taken it.
  const [unsaved, setUnsaved] = useState(false);
  const signingUp = useSyncExternalStore(subscribeSigningUp, isSigningUp);

  useEffect(() => {
    let unsubDoc: (() => void) | null = null;
    let graceTimer: ReturnType<typeof setTimeout> | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const stopDoc = () => {
      unsubDoc?.();
      unsubDoc = null;
      if (graceTimer) clearTimeout(graceTimer);
      if (retryTimer) clearTimeout(retryTimer);
      graceTimer = retryTimer = null;
    };

    const watch = (uid: string) => {
      unsubDoc = onSnapshot(
        doc(db, 'users', uid),
        { includeMetadataChanges: true },
        (snap) => {
          attempt = 0;
          if (snap.exists()) {
            if (graceTimer) clearTimeout(graceTimer);
            graceTimer = null;
            setUnsaved(snap.metadata.hasPendingWrites);
            setSession({ status: 'signed-in', user: snap.data() as UserDoc, uid });
          } else if (snap.metadata.fromCache) {
            // Missing only from the local cache (slow or offline): keep waiting.
            if (!graceTimer) setSession({ status: 'loading', user: null, uid });
          } else if (!graceTimer) {
            graceTimer = setTimeout(
              () => setSession({ status: 'needs-profile', user: null, uid }),
              MISSING_DOC_GRACE_MS,
            );
          }
        },
        (e) => {
          reportFailure('profile', e);
          unsubDoc?.();
          unsubDoc = null;
          if (graceTimer) clearTimeout(graceTimer);
          graceTimer = null;
          setSession({ status: 'error', user: null, uid });
          const delay = Math.min(RETRY_BASE_MS * 2 ** attempt, RETRY_MAX_MS);
          attempt++;
          const again = () => {
            if (retryTimer) clearTimeout(retryTimer);
            retryTimer = null;
            watch(uid);
          };
          retryTimer = setTimeout(again, delay);
          retryNow = () => {
            if (!retryTimer) return;
            attempt = 0;
            again();
          };
        },
      );
    };

    const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
      stopDoc();
      attempt = 0;
      if (!fbUser) {
        setSession({ status: 'signed-out', user: null, uid: null });
        return;
      }
      setSession({ status: 'loading', user: null, uid: fbUser.uid });
      watch(fbUser.uid);
    });

    return () => {
      stopDoc();
      unsubAuth();
    };
  }, []);

  // Mid sign-up the profile doesn't exist yet by design. One the server hasn't confirmed doesn't count either:
  // createAccount may still give up on it and remove the account, and the member would be thrown off their card.
  const waiting = signingUp && (session.status === 'needs-profile' || (session.status === 'signed-in' && unsaved));
  return useMemo(() => (waiting ? { ...session, status: 'loading', user: null } : session), [session, waiting]);
}
