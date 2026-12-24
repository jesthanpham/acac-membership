import { useEffect } from 'react';
import type { DoorLook } from './doorResult';

/**
 * Buzz and beep for the door scanner, so the exec can keep their eyes on the person. iPhones have no vibration on
 * the web, and stay silent when the ring switch is off.
 */

export const MUTED_KEY = 'acac.scanMuted';

/** Milliseconds on, off, on… */
const BUZZ: Record<DoorLook, number[]> = {
  member: [80],
  'no-photo': [80, 60, 80],
  'own-retry': [80, 60, 80],
  duplicate: [200, 80, 200],
  'not-member': [400],
  'not-card': [60, 60, 60, 60, 60],
  'no-answer': [60, 60, 60, 60, 60],
  'no-event': [60, 60, 60, 60, 60],
};

export function isMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setMuted(muted: boolean): void {
  try {
    if (muted) localStorage.setItem(MUTED_KEY, '1');
    else localStorage.removeItem(MUTED_KEY);
  } catch {
    // Storage is blocked: the choice lasts until the screen closes.
  }
}

let ctx: AudioContext | null = null;

/** Browsers only allow sound after a tap, so call this from a press handler. Safe to call again. */
export function unlockSound(): void {
  if (typeof window === 'undefined') return;
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  try {
    ctx ??= new Ctx();
    if (ctx.state !== 'running') void ctx.resume().catch(() => undefined);
  } catch {
    // No sound on this device.
  }
}

/** High and short is ok, low and long is not. */
function beep(ok: boolean): void {
  if (!ctx || ctx.state !== 'running') return;
  const length = ok ? 0.12 : 0.35;
  const now = ctx.currentTime;
  const tone = ctx.createOscillator();
  const volume = ctx.createGain();
  tone.type = ok ? 'sine' : 'square';
  tone.frequency.value = ok ? 1046 : 220;
  // Fading out avoids a click at the end.
  volume.gain.setValueAtTime(ok ? 0.4 : 0.2, now);
  volume.gain.exponentialRampToValueAtTime(0.001, now + length);
  tone.connect(volume).connect(ctx.destination);
  tone.start(now);
  tone.stop(now + length);
}

export function signal(look: DoorLook): void {
  try {
    if (typeof navigator !== 'undefined') navigator.vibrate?.(BUZZ[look]);
    beep(look === 'member');
  } catch {
    // Never let a beep get in the way of the result.
  }
}

/** Unlocks sound on any tap, for when the scanner was opened by a reload or the phone suspended it. */
export function useUnlockSound(): void {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    // Capturing, because buttons stop the click from reaching the document.
    document.addEventListener('touchend', unlockSound, true);
    document.addEventListener('click', unlockSound, true);
    return () => {
      document.removeEventListener('touchend', unlockSound, true);
      document.removeEventListener('click', unlockSound, true);
    };
  }, []);
}
