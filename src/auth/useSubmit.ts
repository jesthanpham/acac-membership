import { useRef, useState } from 'react';
import { authErrorMessage } from './errorMessages';

/**
 * One form submission at a time.
 * - `run`: does the work and throws if it fails
 * - `failed`: what to say when the error has no text of its own
 */
export function useSubmit(run: () => Promise<void>, failed: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false); // Enter pressed twice arrives before `busy` has rendered

  async function submit() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await run();
    } catch (e) {
      setError(authErrorMessage(e, failed));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { busy, error, submit };
}
