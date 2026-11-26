/** jest-expo runs a native-like environment with no localStorage; install an in-memory one. */
export function installFakeStorage() {
  const data = new Map<string, string>();
  const storage = {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
  };
  (globalThis as any).localStorage = storage;
  return storage;
}
