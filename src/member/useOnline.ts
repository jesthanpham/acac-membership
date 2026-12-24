import { useSyncExternalStore } from 'react';

const canListen = () => typeof window !== 'undefined' && typeof window.addEventListener === 'function';

function subscribe(cb: () => void) {
  if (!canListen()) return () => {};
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
}

/** False only when the device itself says it has no connection. True does not promise that the internet works. */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, () => typeof navigator === 'undefined' || navigator.onLine !== false);
}
