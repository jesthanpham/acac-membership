import { useState } from 'react';
import { signOutNow } from '@/auth/useSession';
import { reportFailure } from '@/report/reportFailure';
import { ConfirmSheet, TextButton } from '@/ui/kit';

export function SignOut() {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signOut = async () => {
    setBusy(true);
    setError(null);
    try {
      await signOutNow();
      setAsking(false);
    } catch (e) {
      reportFailure('signOut', e);
      setError("Couldn't sign out. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <TextButton label="Sign out" tone="muted" onPress={() => setAsking(true)} />
      <ConfirmSheet
        visible={asking}
        title="Sign out?"
        body="This removes the saved card from this phone. You'll need a connection to sign in and see it again."
        confirmLabel="Sign out"
        busy={busy}
        error={error}
        onConfirm={() => void signOut()}
        onCancel={() => {
          setAsking(false);
          setError(null);
        }}
      />
    </>
  );
}
