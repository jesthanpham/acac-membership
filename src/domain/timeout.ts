/** Rejects with `makeError()` if `p` hasn't settled within `ms`. The timer is cleared either way. */
export function withTimeout<T>(p: Promise<T>, ms: number, makeError: () => Error): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(makeError()), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}
