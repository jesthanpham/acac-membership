import { useRef, useState } from 'react';

/**
 * Runs one save at a time. A second tap is dropped even if it lands before the button has been redrawn as busy.
 * `busy` is the key of the running save, or null.
 */
export function useSaving() {
  const [busy, setBusy] = useState<string | null>(null);
  const running = useRef(false);
  const run = async <T,>(key: string, save: () => Promise<T>): Promise<T | null> => {
    if (running.current) return null;
    running.current = true;
    setBusy(key);
    try {
      return await save();
    } finally {
      running.current = false;
      setBusy(null);
    }
  };
  return { busy, run };
}
