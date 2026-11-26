import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { clearSnapshot } from '@/card/cardSnapshot';
import { auth, db } from '@/firebase';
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

export function useSession(): Session {
  const [session, setSession] = useState<Session>({ status: 'loading', user: null, uid: null });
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
        () => {
          unsubDoc?.();
          unsubDoc = null;
          if (graceTimer) clearTimeout(graceTimer);
          graceTimer = null;
          setSession({ status: 'error', user: null, uid });
          const delay = Math.min(RETRY_BASE_MS * 2 ** attempt, RETRY_MAX_MS);
          attempt++;
          retryTimer = setTimeout(() => watch(uid), delay);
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

  // Mid sign-up the profile doesn't exist yet by design.
  if (signingUp && session.status === 'needs-profile') return { ...session, status: 'loading' };
  return session;
}
