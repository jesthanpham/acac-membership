import { useCallback, useRef } from 'react';

type Focusable = { focus: () => void };

/** A field sent with Enter loses focus just after, so wait for that. The message under the field is there by then too. */
export const FOCUS_DELAY_MS = 50;

/**
 * Moves focus to the first field that needs fixing when a form is sent, so nobody has to go looking for it.
 * - `field(name)`: the ref for that field
 * - `focusInvalid(problems)`: call on submit; false when there is nothing to fix. The first key with a problem wins.
 */
export function useInvalidFocus<K extends string>() {
  const inputs = useRef(new Map<K, Focusable>());
  const field = useCallback(
    (name: K) => (el: Focusable | null) => {
      if (el) inputs.current.set(name, el);
      else inputs.current.delete(name);
    },
    [],
  );
  const focusInvalid = useCallback((problems: Partial<Record<K, string | null>>): boolean => {
    const wrong = (Object.keys(problems) as K[]).find((k) => problems[k]);
    if (wrong) setTimeout(() => inputs.current.get(wrong)?.focus(), FOCUS_DELAY_MS);
    return wrong !== undefined;
  }, []);
  return { field, focusInvalid };
}
