// Tiny external store: true while createAccount is running, so the session reports 'loading'
// (instead of 'needs-profile') and the sign-up screen stays mounted to show any error.
let active = 0;
const listeners = new Set<() => void>();

export const isSigningUp = () => active > 0;

export function subscribeSigningUp(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export async function whileSigningUp<T>(fn: () => Promise<T>): Promise<T> {
  active++;
  listeners.forEach((l) => l());
  try {
    return await fn();
  } finally {
    active--;
    listeners.forEach((l) => l());
  }
}
