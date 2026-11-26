import { CameraView } from 'expo-camera';

export type QrScannerProps = { onScan: (text: string) => void; paused?: boolean };

/** Native QR scanner (not exercised until the native build). */
export function QrScanner({ onScan, paused }: QrScannerProps) {
  return (
    <CameraView
      style={{ flex: 1 }}
      facing="back"
      barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
      onBarcodeScanned={paused ? undefined : (r) => onScan(r.data)}
    />
  );
}
