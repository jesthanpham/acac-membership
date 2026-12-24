import { Platform } from 'react-native';

/** Chrome's `beforeinstallprompt` event, which TypeScript's DOM types leave out. */
export interface InstallEvent extends Event {
  prompt(): Promise<unknown>;
}

declare global {
  interface WindowEventMap {
    beforeinstallprompt: InstallEvent;
  }
}

let attachedTo: unknown = null;
let captured: InstallEvent | null = null;
const subscribers = new Set<(e: InstallEvent | null) => void>();

/**
 * Listens for `beforeinstallprompt` from app start, so an early event is not lost before the card mounts.
 * Safe to call repeatedly.
 */
export function startCapturingInstallPrompt(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || attachedTo === window) return;
  attachedTo = window;
  captured = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    setInstallEvent(e);
  });
}

export function getInstallEvent(): InstallEvent | null {
  return captured;
}

export function setInstallEvent(e: InstallEvent | null): void {
  captured = e;
  subscribers.forEach((fn) => fn(e));
}

export function subscribeInstallEvent(fn: (e: InstallEvent | null) => void): () => void {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}
