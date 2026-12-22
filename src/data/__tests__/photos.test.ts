import { manipulateAsync } from 'expo-image-manipulator';
import { deleteObject, getBlob } from 'firebase/storage';
import { resetFake, store } from './fakeFirestore';
import { checkPhotoFile, MAX_PHOTO_BYTES, PhotoFileError, photoDataUrl, preparePhoto, rejectPhoto } from '../photos';

jest.mock('expo-image-manipulator', () => ({ manipulateAsync: jest.fn(), SaveFormat: { JPEG: 'jpeg' } }));
jest.mock('firebase/functions', () => ({ httpsCallable: jest.fn() }));
jest.mock('firebase/firestore', () => jest.requireActual('./fakeFirestore').firestore);
jest.mock('firebase/storage', () => ({
  ref: (_s: unknown, path: string) => path,
  uploadBytes: jest.fn(),
  getBlob: jest.fn(),
  deleteObject: jest.fn(async () => {}),
}));
jest.mock('@/firebase', () => ({ storage: {}, db: {}, functions: {} }));

const problem = async (p: Promise<unknown>) => p.then(() => null, (e) => (e instanceof PhotoFileError ? e.problem : e));

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('preparePhoto', () => {
  const blob = new Blob(['x'], { type: 'image/jpeg' });

  it.each([
    ['wide', 1000, 600, { originX: 200, originY: 0, width: 600, height: 600 }],
    ['tall', 600, 1001, { originX: 0, originY: 200, width: 600, height: 600 }],
  ])('crops a %s photo to its middle', async (_n, width, height, crop) => {
    (global as any).fetch = jest.fn(async () => ({ blob: async () => blob }));
    (manipulateAsync as jest.Mock).mockResolvedValueOnce({ uri: 'probe', width, height }).mockResolvedValueOnce({ uri: 'out' });
    expect(await preparePhoto('file://selfie.jpg')).toBe(blob);
    expect((manipulateAsync as jest.Mock).mock.calls[1][1]).toEqual([{ crop }, { resize: { width: 480, height: 480 } }]);
  });
  it('refuses a picked file that is not an image before decoding it', async () => {
    (global as any).fetch = jest.fn(async () => ({ blob: async () => new Blob(['%PDF'], { type: 'application/pdf' }) }));
    expect(await problem(preparePhoto('blob:http://localhost/1'))).toBe('not-image');
    expect(manipulateAsync).not.toHaveBeenCalled();
  });
  it('says so when the browser cannot open the image', async () => {
    (manipulateAsync as jest.Mock).mockRejectedValueOnce(new Error('decode'));
    expect(await problem(preparePhoto('file://x.heic', { type: 'image/heic', size: 10 }))).toBe('unreadable');
  });
});

test('checkPhotoFile allows images under 15 MB and files it knows nothing about', () => {
  expect(() => checkPhotoFile({ type: 'image/png', size: MAX_PHOTO_BYTES - 1 })).not.toThrow();
  expect(() => checkPhotoFile({ type: '', size: undefined })).not.toThrow();
  expect(() => checkPhotoFile({ type: 'image/png', size: MAX_PHOTO_BYTES })).toThrow('over 15 MB');
  expect(() => checkPhotoFile({ type: 'video/mp4', size: 1 })).toThrow('not a photo');
});

test('photoDataUrl rejects when the photo cannot be read', async () => {
  (getBlob as jest.Mock).mockRejectedValue(new Error('storage/unauthorized'));
  await expect(photoDataUrl('photos/u1/1.jpg')).rejects.toThrow('storage/unauthorized');
});

describe('rejectPhoto', () => {
  const pending = (path: string) => resetFake({ 'users/u1': { photoPath: 'photos/u1/0.jpg', pendingPhotoPath: path } });

  it('clears the pending photo, keeps the approved one, and deletes the file', async () => {
    pending('photos/u1/1.jpg');
    await rejectPhoto('u1', 'photos/u1/1.jpg');
    expect(store.get('users/u1')).toEqual({ photoPath: 'photos/u1/0.jpg', pendingPhotoPath: null });
    expect((deleteObject as jest.Mock).mock.calls).toEqual([['photos/u1/1.jpg']]);
  });
  it('still succeeds if the file cannot be deleted', async () => {
    pending('photos/u1/1.jpg');
    (deleteObject as jest.Mock).mockRejectedValueOnce(new Error('denied'));
    await rejectPhoto('u1', 'photos/u1/1.jpg');
    expect(store.get('users/u1')).toMatchObject({ pendingPhotoPath: null });
  });
  it('touches nothing if the photo changed since the exec looked', async () => {
    pending('photos/u1/2.jpg');
    await expect(rejectPhoto('u1', 'photos/u1/1.jpg')).rejects.toThrow('Photo changed, check again');
    expect(store.get('users/u1')).toMatchObject({ pendingPhotoPath: 'photos/u1/2.jpg' });
    expect(deleteObject).not.toHaveBeenCalled();
  });
  it("never deletes a file in somebody else's folder", async () => {
    pending('photos/other/1.jpg');
    await rejectPhoto('u1', 'photos/other/1.jpg');
    expect(store.get('users/u1')).toMatchObject({ pendingPhotoPath: null });
    expect(deleteObject).not.toHaveBeenCalled();
  });
});
