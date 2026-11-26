import { onAuthStateChanged } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { auth, db } from '@/firebase';
import type { UserDoc } from '@/types';

export type Session = {
  status: 'loading' | 'signed-out' | 'signed-in';
  user: UserDoc | null;
  uid: string | null;
};

/** How long to wait for users/{uid} to appear right after sign-up before giving up. */
const MISSING_DOC_GRACE_MS = 5000;

export function useSession(): Session {
  const [session, setSession] = useState<Session>({ status: 'loading', user: null, uid: null });

  useEffect(() => {
    let unsubDoc: (() => void) | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const clear = () => {
      unsubDoc?.();
      unsubDoc = null;
      if (timer) clearTimeout(timer);
      timer = null;
    };

    const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
      clear();
      if (!fbUser) {
        setSession({ status: 'signed-out', user: null, uid: null });
        return;
      }
      setSession({ status: 'loading', user: null, uid: fbUser.uid });
      unsubDoc = onSnapshot(
        doc(db, 'users', fbUser.uid),
        (snap) => {
          if (snap.exists()) {
            if (timer) clearTimeout(timer);
            timer = null;
            setSession({ status: 'signed-in', user: snap.data() as UserDoc, uid: fbUser.uid });
          } else if (!timer) {
            // Doc is written just after the account is created; stay in loading for a moment.
            timer = setTimeout(
              () => setSession({ status: 'signed-out', user: null, uid: fbUser.uid }),
              MISSING_DOC_GRACE_MS,
            );
          }
        },
        () => setSession({ status: 'signed-out', user: null, uid: null }),
      );
    });

    return () => {
      clear();
      unsubAuth();
    };
  }, []);

  return session;
}
