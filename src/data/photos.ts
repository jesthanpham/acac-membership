import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { deleteObject, getBlob, ref, uploadBytes } from 'firebase/storage';
import { db, storage } from '@/firebase';
import { withTimeout } from '@/domain/timeout';
import { reportFailure } from '@/report/reportFailure';
import type { PhotoUploadsDoc } from '../types';
import { PHOTO_CHANGED } from './memberships';
import { SaveTimeoutError, saveNow, WRITE_TIMEOUT_MS } from './saving';

const SIZE = 480;
export const MAX_PHOTO_BYTES = 15 * 1024 * 1024;

export type PhotoFileProblem = 'not-image' | 'too-big' | 'unreadable';
const PROBLEM_TEXT: Record<PhotoFileProblem, string> = {
  'not-image': 'That file is not a photo. Pick a JPG or PNG.',
  'too-big': 'That photo is over 15 MB. Pick a smaller one.',
  unreadable: "Couldn't open that photo. Try another one.",
};

/** A picked file that can't be used. The message can be shown as it is. */
export class PhotoFileError extends Error {
  readonly problem: PhotoFileProblem;
  constructor(problem: PhotoFileProblem) {
    super(PROBLEM_TEXT[problem]);
    this.name = 'PhotoFileError';
    this.problem = problem;
  }
}

/** Throws PhotoFileError unless this is an image under 15 MB. Details the browser doesn't know are let through. */
export function checkPhotoFile(file: { type?: string | null; size?: number | null }): void {
  if (file.type && !file.type.toLowerCase().startsWith('image/')) throw new PhotoFileError('not-image');
  if (file.size != null && file.size >= MAX_PHOTO_BYTES) throw new PhotoFileError('too-big');
}

/**
 * Center-crop to a square, resize to 480x480 and encode as JPEG at quality 0.7. Throws PhotoFileError if the
 * file is not a usable image. Pass `file` when the picker says what it is; otherwise a web uri is looked at.
 */
export async function preparePhoto(uri: string, file?: { type?: string | null; size?: number | null }): Promise<Blob> {
  if (file) checkPhotoFile(file);
  else if (/^(blob|data):/.test(uri)) {
    const picked = await fetch(uri).then((r) => r.blob(), () => null);
    if (!picked) throw new PhotoFileError('unreadable');
    checkPhotoFile(picked);
  }
  const probe = await manipulateAsync(uri, []).catch(() => {
    throw new PhotoFileError('unreadable');
  });
  if (!probe.width || !probe.height) throw new PhotoFileError('unreadable');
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

/** After this many photos, the rules take one a day from each person. The same number is in firestore.rules. */
export const PHOTO_LIMIT = 20;
export const PHOTO_LIMIT_CODE = 'app/photo-limit';

/**
 * Count one more photo for this person and return its number; the storage rules take no photo that wasn't counted.
 * A number that is never used does no harm, so a save that took too long can simply be tried again.
 */
async function countPhoto(uid: string): Promise<number> {
  const ref = doc(db, 'photoUploads', uid);
  let count = 0;
  const save = runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    count = (snap.exists() ? (snap.data() as PhotoUploadsDoc).count : 0) + 1;
    tx.set(ref, { count, lastAt: serverTimestamp() });
  });
  try {
    await withTimeout(save, WRITE_TIMEOUT_MS, () => new SaveTimeoutError());
  } catch (e) {
    if (count > PHOTO_LIMIT && (e as { code?: string } | null)?.code === 'permission-denied') {
      throw Object.assign(new Error('Too many photos sent'), { code: PHOTO_LIMIT_CODE });
    }
    throw e;
  }
  return count;
}

/** Upload to photos/{uid}/{number}.jpg and return the storage path. */
export async function uploadPhoto(uid: string, photo: Blob): Promise<string> {
  const path = `photos/${uid}/${await countPhoto(uid)}.jpg`;
  await uploadBytes(ref(storage, path), photo, { contentType: 'image/jpeg' });
  return path;
}

/** The photo's bytes, read under the storage rules. */
const photoBlob = (path: string) => getBlob(ref(storage, path));

/** An object URL for a stored photo. The caller must URL.revokeObjectURL it when done. Rejects if it can't be read. */
export async function photoObjectUrl(path: string): Promise<string> {
  return URL.createObjectURL(await photoBlob(path));
}

/** A stored photo as a data URL, for the offline card. Rejects if it can't be read. */
export async function photoDataUrl(path: string): Promise<string> {
  return blobToDataUrl(await photoBlob(path));
}

export async function deletePhoto(path: string): Promise<void> {
  await withTimeout(deleteObject(ref(storage, path)), WRITE_TIMEOUT_MS, () => new SaveTimeoutError(true));
}

/**
 * Turn down the pending photo the exec saw; throws PHOTO_CHANGED if a different one is pending now. The file is
 * then deleted if possible: once nothing points at it, a leftover is only clutter (see scripts/orphan-photos.mjs).
 */
export async function rejectPhoto(uid: string, pendingPath: string): Promise<void> {
  const userRef = doc(db, 'users', uid);
  const approvedPath = await saveNow(async (tx) => {
    const snap = await tx.get(userRef);
    const user = snap.exists() ? snap.data() : null;
    if (user?.pendingPhotoPath !== pendingPath) throw new Error(PHOTO_CHANGED);
    tx.update(userRef, { pendingPhotoPath: null });
    return user.photoPath ?? null;
  });
  // The same file can be both, if they sent their approved photo again. The card still needs it.
  if (pendingPath === approvedPath) return;
  // The path is the member's own text, so never delete outside their folder.
  if (!pendingPath.startsWith(`photos/${uid}/`)) return;
  await deletePhoto(pendingPath).catch((e) => reportFailure('deleteRejectedPhoto', e));
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read the photo')));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the photo'));
    reader.readAsDataURL(blob);
  });
}
