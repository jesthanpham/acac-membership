import QrScannerLib from 'qr-scanner';
import { useEffect, useRef } from 'react';

export type QrScannerProps = { onScan: (text: string) => void; paused?: boolean };

/** Rear-camera QR scanner for the web build. Stops the camera on unmount. */
export function QrScanner({ onScan, paused }: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scannerRef = useRef<QrScannerLib | null>(null);
  const onScanRef = useRef(onScan);
  useEffect(() => {
    onScanRef.current = onScan;
  });

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const scanner = new QrScannerLib(video, (r) => onScanRef.current(r.data), {
      preferredCamera: 'environment',
      returnDetailedScanResult: true,
      highlightScanRegion: true,
    });
    scannerRef.current = scanner;
    scanner.start().catch((e) => console.warn('camera failed', e));
    return () => {
      scannerRef.current = null;
      // pause(true) stops the MediaStream tracks at once; stop()/destroy() alone wait ~300 ms.
      void scanner.pause(true);
      scanner.destroy();
    };
  }, []);

  useEffect(() => {
    const scanner = scannerRef.current;
    if (!scanner) return;
    if (paused) scanner.pause();
    else scanner.start().catch((e) => console.warn('camera failed', e));
  }, [paused]);

  return <video ref={videoRef} playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />;
}
