import QrScannerLib from 'qr-scanner';
import { useEffect, useRef } from 'react';
import { recoverFromChunkError } from '@/pwa/chunkRecovery';
import { reportFailure } from '@/report/reportFailure';
import type { CameraProblem } from './CameraError';

export type QrScannerProps = { onScan: (text: string) => void; onError: (problem: CameraProblem) => void };

/**
 * Why the camera did not start. qr-scanner hides the browser's error behind "Camera not found.", so check the
 * permission, and where that isn't conclusive ask for the camera once more to see the real error.
 */
async function findProblem(): Promise<CameraProblem> {
  try {
    const status = await navigator.permissions.query({ name: 'camera' as PermissionName });
    if (status.state === 'denied') return 'permission';
  } catch {
    // Not every browser can query the camera permission.
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    stream.getTracks().forEach((t) => t.stop());
  } catch (e) {
    if ((e as { name?: string } | null)?.name === 'NotAllowedError') return 'permission';
  }
  return 'camera';
}

/** Hidden for less than this (a notification, a glance at another app), the camera is kept. */
export const HIDDEN_STOP_MS = 5000;

const isLive = (video: HTMLVideoElement) =>
  (video.srcObject as MediaStream | null)?.getVideoTracks().some((t) => t.readyState === 'live') ?? false;

/**
 * Rear-camera QR scanner for the web build. The camera runs for as long as this is mounted, because stopping it
 * means a black flash and, in an iPhone home-screen app, maybe another permission prompt. To pause, ignore what
 * `onScan` gets. It stops on unmount and while the page is hidden for more than a few seconds.
 */
export function QrScanner({ onScan, onError }: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const latest = useRef({ onScan, onError });
  useEffect(() => {
    latest.current = { onScan, onError };
  });

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let gone = false;
    const scanner = new QrScannerLib(
      video,
      (r) => latest.current.onScan(r.data),
      { preferredCamera: 'environment', returnDetailedScanResult: true, maxScansPerSecond: 10 },
    );
    // qr-scanner's own handler stops the camera as soon as the page is hidden and drops any error on return.
    const own = (scanner as unknown as { _onVisibilityChange?: () => void })._onVisibilityChange;
    if (own) document.removeEventListener('visibilitychange', own);

    const start = async () => {
      try {
        await scanner.start();
      } catch (e) {
        // AbortError: play() was cut short by a stop, which is not a camera problem.
        if (gone || recoverFromChunkError(e) || (e as { name?: string } | null)?.name === 'AbortError') return;
        const problem = await findProblem();
        // qr-scanner's error doesn't say that the person refused the camera, which is no fault of the app.
        if (problem !== 'permission') reportFailure('camera', e);
        if (!gone) latest.current.onError(problem);
      }
    };
    let starting = start();

    let hiddenAt: number | null = null;
    let stopTimer: ReturnType<typeof setTimeout> | undefined;
    const resume = async (keep: boolean) => {
      await starting;
      if (gone || document.hidden) return;
      if (keep && isLive(video)) {
        try {
          if (video.paused) await video.play();
          return;
        } catch {
          // The browser took the camera away while hidden: start over.
        }
        if (gone || document.hidden) return;
      }
      // start() does nothing unless the scanner is paused first.
      await scanner.pause(true);
      if (!gone) starting = start();
    };
    const onVisibility = () => {
      clearTimeout(stopTimer);
      if (document.hidden) {
        hiddenAt = Date.now();
        stopTimer = setTimeout(() => void scanner.pause(true), HIDDEN_STOP_MS);
      } else {
        // Phones freeze timers in the background, so the clock decides, not whether the timer ran.
        const keep = hiddenAt === null || Date.now() - hiddenAt < HIDDEN_STOP_MS;
        hiddenAt = null;
        void resume(keep);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      gone = true;
      clearTimeout(stopTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      // pause(true) stops the MediaStream tracks at once; stop()/destroy() alone wait ~300 ms.
      void scanner.pause(true);
      scanner.destroy();
    };
  }, []);

  return <video ref={videoRef} playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />;
}
