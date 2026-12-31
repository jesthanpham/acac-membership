import { Platform } from 'react-native';
import { isChunkLoadError } from '@/pwa/chunkRecovery';
import { cleanStack } from './describeFailure';
import { reportFailure, sendWaiting, setSender, type SendReport } from './reportFailure';

/** For errors nothing caught. A browser extension's own errors arrive here too, so it must come from our files. */
function reportUncaught(e: unknown): void {
  // A missing screen file reloads the page by itself (src/pwa/chunkRecovery.ts).
  if (!e || isChunkLoadError(e)) return;
  const { code, stack } = e as { code?: unknown; stack?: unknown };
  if (typeof code !== 'string' && !cleanStack(typeof stack === 'string' ? stack : '')) return;
  reportFailure('uncaught', e);
}

let started = false;

/** Starts sending reports, first whatever waited from last time. Safe to call repeatedly; as early as possible. */
export function startReporting(sender: SendReport): void {
  if (started || Platform.OS !== 'web' || typeof window === 'undefined') return;
  started = true;
  setSender(sender);
  window.addEventListener('error', (e) => reportUncaught(e.error));
  window.addEventListener('unhandledrejection', (e) => reportUncaught(e.reason));
  window.addEventListener('online', () => void sendWaiting());
  void sendWaiting();
}
