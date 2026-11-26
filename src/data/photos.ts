import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from '@/firebase';

const SIZE = 480;

/** Center-crop to a square, resize to 480x480 and encode as JPEG at quality 0.7. */
export async function preparePhoto(uri: string): Promise<Blob> {
  const probe = await manipulateAsync(uri, []);
  const side = Math.min(probe.width, probe.height);
  const out = await manipulateAsync(
    uri,
    [
      {
        crop: {
          originX: Math.floor((probe.width - side) / 2),
          originY: Math.floor((probe.height - side) / 2),
          width: side,
          height: side,
        },
      },
      { resize: { width: SIZE, height: SIZE } },
    ],
    { compress: 0.7, format: SaveFormat.JPEG },
  );
  const res = await fetch(out.uri);
  return res.blob();
}

/** Upload to photos/{uid}/{timestamp}.jpg and return the storage path. */
export async function uploadPhoto(uid: string, photo: Blob): Promise<string> {
  const path = `photos/${uid}/${Date.now()}.jpg`;
  await uploadBytes(ref(storage, path), photo, { contentType: 'image/jpeg' });
  return path;
}

export function photoDownloadUrl(path: string): Promise<string> {
  return getDownloadURL(ref(storage, path));
}

/** Fetch an image and return it as a data URL (for the offline card). Null if anything fails. */
export async function urlToDataUrl(url: string): Promise<string | null> {
  try {
    const blob = await (await fetch(url)).blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
