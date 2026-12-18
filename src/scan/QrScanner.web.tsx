import QrScannerLib from 'qr-scanner';
import { useCallback, useEffect, useRef } from 'react';
import type { CameraProblem } from './CameraError';

export type QrScannerProps = { onScan: (text: string) => void; onError: (problem: CameraProblem) => void; paused?: boolean };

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

/** Rear-camera QR scanner for the web build. Stops the camera on unmount. */
export function QrScanner({ onScan, onError, paused }: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scannerRef = useRef<QrScannerLib | null>(null);
  const onScanRef = useRef(onScan);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onScanRef.current = onScan;
    onErrorRef.current = onError;
  });

  const wasPaused = useRef(false);

  const start = useCallback(async (scanner: QrScannerLib) => {
    try {
      await scanner.start();
    } catch (e) {
      // AbortError: play() was cut short by a pause, which is not a camera problem.
      if (scannerRef.current !== scanner || (e as { name?: string } | null)?.name === 'AbortError') return;
      console.warn('camera failed', e);
      const problem = await findProblem();
      if (scannerRef.current === scanner) onErrorRef.current(problem);
    }
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const scanner = new QrScannerLib(video, (r) => onScanRef.current(r.data), {
      preferredCamera: 'environment',
      returnDetailedScanResult: true,
      highlightScanRegion: true,
    });
    scannerRef.current = scanner;
    void start(scanner);
    return () => {
      scannerRef.current = null;
      // pause(true) stops the MediaStream tracks at once; stop()/destroy() alone wait ~300 ms.
      void scanner.pause(true);
      scanner.destroy();
    };
  }, [start]);

  useEffect(() => {
    const scanner = scannerRef.current;
    if (!scanner) return;
    if (paused) {
      wasPaused.current = true;
      void scanner.pause();
    } else if (wasPaused.current) {
      wasPaused.current = false;
      void start(scanner);
    }
  }, [paused, start]);

  return <video ref={videoRef} playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />;
}
