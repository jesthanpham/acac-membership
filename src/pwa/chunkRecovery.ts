import { Platform } from 'react-native';
import { applyUpdate } from './updates';

export const RELOADED_KEY = 'acac.chunkReloadAt';
/** A second failure this soon means the reload didn't help, so show the error instead of looping. */
export const RETRY_AFTER_MS = 5 * 60_000;

const MESSAGES =
  /Loading module .+ failed|did not finish registering its modules|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/i;

/** A screen's code file could not be loaded, usually because a deploy replaced it. */
export function isChunkLoadError(e: unknown): boolean {
  const { name, message } = (e ?? {}) as { name?: unknown; message?: unknown };
  return name === 'AsyncRequireError' || (typeof message === 'string' && MESSAGES.test(message));
}

let recovering = false;

/** Reloads once to pick up the current files. Returns false if `e` is something else or a reload won't help. */
export function recoverFromChunkError(e: unknown): boolean {
  if (Platform.OS !== 'web' || !isChunkLoadError(e)) return false;
  if (recovering) return true;
  if (navigator.onLine === false) return false;
  try {
    const last = Number(sessionStorage.getItem(RELOADED_KEY));
    if (last && Date.now() - last < RETRY_AFTER_MS) return false;
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  } catch {
    return false; // can't remember the reload, so it could loop
  }
  recovering = true;
  applyUpdate();
  return true;
}

let installed = false;

/** Catches failed loads that never reach a screen, such as a preload. Safe to call repeatedly. */
export function installChunkRecovery(): void {
  if (installed || Platform.OS !== 'web' || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('unhandledrejection', (e) => recoverFromChunkError(e.reason));
  window.addEventListener('error', (e) => recoverFromChunkError(e.error));
}
