import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { ref, uploadBytes } from 'firebase/storage';
import { preparePhoto, uploadPhoto } from '../photos';

jest.mock('expo-image-manipulator', () => ({
  manipulateAsync: jest.fn(),
  SaveFormat: { JPEG: 'jpeg' },
}));
jest.mock('firebase/storage', () => ({
  ref: jest.fn((_s: unknown, path: string) => ({ fullPath: path })),
  uploadBytes: jest.fn(async () => ({})),
}));
jest.mock('@/firebase', () => ({ storage: {} }));

describe('preparePhoto', () => {
  it('center-crops, resizes to 480x480 and encodes JPEG at quality 0.7', async () => {
    const blob = new Blob(['x'], { type: 'image/jpeg' });
    (global as any).fetch = jest.fn(async () => ({ blob: async () => blob }));
    (manipulateAsync as jest.Mock)
      .mockResolvedValueOnce({ uri: 'probe', width: 1000, height: 600 })
      .mockResolvedValueOnce({ uri: 'out', width: 480, height: 480 });

    const result = await preparePhoto('file://selfie.jpg');

    expect(manipulateAsync).toHaveBeenLastCalledWith(
      'file://selfie.jpg',
      [
        { crop: { originX: 200, originY: 0, width: 600, height: 600 } },
        { resize: { width: 480, height: 480 } },
      ],
      { compress: 0.7, format: SaveFormat.JPEG },
    );
    expect(global.fetch).toHaveBeenCalledWith('out');
    expect(result).toBe(blob);
  });
});

describe('uploadPhoto', () => {
  it('uploads to photos/{uid}/{timestamp}.jpg as image/jpeg and returns the path', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(1234);
    const blob = new Blob(['x']);
    const path = await uploadPhoto('u1', blob);
    expect(path).toBe('photos/u1/1234.jpg');
    expect(ref).toHaveBeenCalledWith({}, 'photos/u1/1234.jpg');
    expect(uploadBytes).toHaveBeenCalledWith({ fullPath: 'photos/u1/1234.jpg' }, blob, {
      contentType: 'image/jpeg',
    });
  });
});
