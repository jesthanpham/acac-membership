import { CameraType, launchCameraAsync, launchImageLibraryAsync, type ImagePickerOptions, type ImagePickerResult } from 'expo-image-picker';
import { useEffect, useState } from 'react';

export type PickedPhoto = { uri: string; type?: string; size?: number };

const OPTIONS: ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 };
const NOT_A_PHOTO = 'That file is not a photo. Pick a JPG or PNG.';
const UNREADABLE = "Couldn't open that photo. Try another one.";

/** The browser keeps a picked file in memory for as long as its address is in use. */
const free = (uri: string | undefined) => {
  if (uri?.startsWith('blob:')) URL.revokeObjectURL(uri);
};

/**
 * A photo from the camera or the library. Backing out of either keeps the photo already picked. Browsers never
 * say that the camera is blocked: it just comes back empty, so the library is always offered too.
 */
export function useSelfie() {
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const uri = photo?.uri;
  useEffect(() => () => free(uri), [uri]);

  async function pick(open: () => Promise<ImagePickerResult>, failed: string) {
    setError(null);
    try {
      const res = await open();
      if (res.canceled) return;
      const file = res.assets?.[0];
      if (!file) setError(failed);
      else if (file.width === 0) {
        free(file.uri);
        setError(UNREADABLE); // the browser can't draw it, e.g. HEIC outside Safari
      } else setPhoto({ uri: file.uri, type: file.mimeType, size: file.fileSize });
    } catch (e) {
      setError(/unsupported file type/i.test(String((e as Error)?.message)) ? NOT_A_PHOTO : failed);
    }
  }

  return {
    photo,
    error,
    take: () => pick(() => launchCameraAsync({ ...OPTIONS, cameraType: CameraType.front }), "The camera didn't open. Choose a photo from your library instead."),
    choose: () => pick(() => launchImageLibraryAsync(OPTIONS), "Your photo library didn't open. Try again."),
    clear: () => setPhoto(null),
  };
}
