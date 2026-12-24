import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

/**
 * App updates. A new service worker installs in the background and waits, so open tabs keep the build files
 * they were loaded with. `applyUpdate` lets it take over and reloads.
 */

/** Don't ask the server for a new version more often than this. */
export const CHECK_EVERY_MS = 60_000;
/** If the new worker never takes over, reload anyway after this long. */
export const TAKEOVER_MS = 3000;

let registration: ServiceWorkerRegistration | null = null;
let ready = false;
let applying = false;
const listeners = new Set<() => void>();

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

function markReady() {
  if (ready) return;
  ready = true;
  listeners.forEach((l) => l());
}

export const isUpdateReady = () => ready;

/** True once a newer version of the app is downloaded and only needs a reload. */
export function useUpdateReady(): boolean {
  return useSyncExternalStore(subscribe, isUpdateReady, isUpdateReady);
}

/** Watches one registration for new versions, and looks for one each time the app comes back into view. */
export function watchForUpdates(reg: ServiceWorkerRegistration): void {
  const container = navigator.serviceWorker;
  registration = reg;

  // With no controller this is the first install, not an update.
  const offer = () => {
    if (reg.waiting && container.controller) markReady();
  };
  const track = (worker: ServiceWorker | null) => worker?.addEventListener('statechange', offer);
  offer();
  track(reg.installing);
  reg.addEventListener('updatefound', () => track(reg.installing));

  let controlled = !!container.controller;
  container.addEventListener('controllerchange', () => {
    if (!controlled) {
      controlled = true;
      return;
    }
    if (applying) window.location.reload();
    else markReady(); // another tab accepted the update; this one still runs the old files
  });

  let checkedAt = Date.now(); // registering already checks
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - checkedAt < CHECK_EVERY_MS) return;
    checkedAt = Date.now();
    reg.update().catch(() => undefined); // offline: try again next time
  });
}

/** Reloads the page, moving to the new version first if one is waiting. */
export function applyUpdate(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || applying) return;
  applying = true;
  const waiting = registration?.waiting;
  if (!waiting) {
    window.location.reload();
    return;
  }
  setTimeout(() => window.location.reload(), TAKEOVER_MS);
  waiting.postMessage({ type: 'SKIP_WAITING' }); // the reload happens on `controllerchange`
}
