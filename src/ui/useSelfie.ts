import { CameraType, launchCameraAsync, requestCameraPermissionsAsync } from 'expo-image-picker';
import { useState } from 'react';

export function useSelfie() {
  const [uri, setUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function take() {
    setError(null);
    try {
      const perm = await requestCameraPermissionsAsync();
      if (!perm.granted) {
        setError('Camera access is needed for your selfie. Allow it in your browser settings and try again.');
        return;
      }
      const res = await launchCameraAsync({ cameraType: CameraType.front, allowsEditing: true, aspect: [1, 1], quality: 1 });
      if (!res.canceled && res.assets[0]) setUri(res.assets[0].uri);
    } catch {
      setError('Could not open the camera. Please try again.');
    }
  }
  return { uri, error, take };
}
