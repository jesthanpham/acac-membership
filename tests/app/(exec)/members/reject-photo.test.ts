import { deleteObject } from 'firebase/storage';
import { resetFake, store } from '@/data/__tests__/fakeFirestore';
import { rejectPhoto } from '@/data/photos';

jest.mock('expo-image-manipulator', () => ({ manipulateAsync: jest.fn(), SaveFormat: { JPEG: 'jpeg' } }));
jest.mock('firebase/functions', () => ({ httpsCallable: jest.fn() }));
jest.mock('firebase/firestore', () => jest.requireActual('@/data/__tests__/fakeFirestore').firestore);
jest.mock('firebase/storage', () => ({ ref: (_s: unknown, path: string) => path, deleteObject: jest.fn(async () => {}) }));
jest.mock('@/firebase', () => ({ storage: {}, db: {}, functions: {} }));

test('rejecting a photo that is also the approved one keeps the file the card uses', async () => {
  resetFake({ 'users/u1': { photoPath: 'photos/u1/1.jpg', pendingPhotoPath: 'photos/u1/1.jpg' } });
  await rejectPhoto('u1', 'photos/u1/1.jpg');
  expect(store.get('users/u1')).toEqual({ photoPath: 'photos/u1/1.jpg', pendingPhotoPath: null });
  expect(deleteObject).not.toHaveBeenCalled();
});
