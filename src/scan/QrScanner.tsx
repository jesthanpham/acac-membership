import { Camera, CameraView } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import type { CameraProblem } from './CameraError';

export type QrScannerProps = { onScan: (text: string) => void; onError: (problem: CameraProblem) => void; paused?: boolean };

/** Scanner for the native apps. Untested: it has never been run on a device. */
export function QrScanner({ onScan, onError, paused }: QrScannerProps) {
  const [granted, setGranted] = useState(false);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  });

  useEffect(() => {
    let cancelled = false;
    Camera.requestCameraPermissionsAsync().then(
      (p) => {
        if (cancelled) return;
        if (p.granted) setGranted(true);
        else onErrorRef.current('permission');
      },
      () => {
        if (!cancelled) onErrorRef.current('camera');
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  if (!granted) return null;
  return (
    <CameraView
      style={{ flex: 1 }}
      facing="back"
      barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
      onMountError={() => onError('camera')}
      onBarcodeScanned={paused ? undefined : (r) => onScan(r.data)}
    />
  );
}
