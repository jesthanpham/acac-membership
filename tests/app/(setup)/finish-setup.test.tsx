import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { launchCameraAsync } from 'expo-image-picker';
import { sendEmailVerification } from 'firebase/auth';
import { setDoc } from 'firebase/firestore';
import { signOutNow } from '@/auth/useSession';
import { uploadPhoto } from '@/data/photos';
import * as timeout from '@/domain/timeout';
import FinishSetup from '../../../app/(setup)/finish-setup';

jest.mock('expo-image-picker', () => ({
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
  CameraType: { front: 'front' },
}));
jest.mock('@/domain/timeout', () => {
  const actual = jest.requireActual('@/domain/timeout');
  return { withTimeout: jest.fn((...a: Parameters<typeof actual.withTimeout>) => actual.withTimeout(...a)) };
});
jest.mock('@/auth/useSession', () => ({ signOutNow: jest.fn() }));
jest.mock('@/firebase', () => ({ auth: { currentUser: { uid: 'u1', email: 'ada@x.ca' } }, db: {}, storage: {} }));
jest.mock('firebase/auth', () => ({ createUserWithEmailAndPassword: jest.fn(), sendEmailVerification: jest.fn(), deleteUser: jest.fn() }));
jest.mock('firebase/firestore', () => ({
  doc: jest.fn((_db: unknown, ...p: string[]) => ({ path: p.join('/') })),
  setDoc: jest.fn(async () => undefined),
  updateDoc: jest.fn(async () => undefined),
  serverTimestamp: jest.fn(() => 'TS'),
}));
jest.mock('@/data/photos', () => ({
  preparePhoto: jest.fn(async () => new Blob(['p'])),
  uploadPhoto: jest.fn(async () => 'photos/u1/1.jpg'),
}));

const fill = async () => {
  (launchCameraAsync as jest.Mock).mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file://s.jpg' }] });
  await fireEvent.press(screen.getByText('Take selfie'));
  await screen.findByText('Retake selfie');
  await fireEvent.changeText(screen.getByPlaceholderText('Full name'), 'Ada');
};

test('Finish setting up shows the no-connection message when the save times out, and lets them retry', async () => {
  // The 30 s limit itself is tested with fake timers on saveProfile; here it is shortened to keep real timers.
  const real = jest.requireActual('@/domain/timeout') as typeof timeout;
  (timeout.withTimeout as jest.Mock).mockImplementationOnce((p, _ms, makeError) => real.withTimeout(p, 20, makeError));
  (uploadPhoto as jest.Mock).mockImplementationOnce(() => new Promise(() => {}));
  await render(<FinishSetup />);
  await fill();
  await fireEvent.press(screen.getByRole('button', { name: 'Finish' }));
  expect(await screen.findByText('Saving took too long. Check your connection and try again.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Finish' })).toBeEnabled();
  expect(timeout.withTimeout).toHaveBeenCalledWith(expect.any(Promise), 30_000, expect.any(Function));
});

test('limits the name to 100 characters, the most the Firestore rules accept', async () => {
  await render(<FinishSetup />);
  expect(screen.getByPlaceholderText('Full name').props.maxLength).toBe(100);
});

test('Sign out goes through signOutNow (which clears the saved card)', async () => {
  await render(<FinishSetup />);
  await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
  expect(signOutNow).toHaveBeenCalled();
});

test('asks for a name, then saves without a photo', async () => {
  (setDoc as jest.Mock).mockClear();
  await render(<FinishSetup />);
  await fireEvent.press(screen.getByRole('button', { name: 'Finish' }));
  expect(await screen.findByText('Enter your full name.')).toBeTruthy();
  expect(setDoc).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByPlaceholderText('Full name'), 'Ada');
  await fireEvent.press(screen.getByRole('button', { name: 'Finish' }));
  await waitFor(() => expect(setDoc).toHaveBeenCalledWith({ path: 'users/u1' }, expect.objectContaining({ name: 'Ada', pendingPhotoPath: null })));
});

test('sends the verification email, which an interrupted sign-up never did', async () => {
  (sendEmailVerification as jest.Mock).mockClear();
  (sendEmailVerification as jest.Mock).mockRejectedValueOnce(new Error('mail'));
  (setDoc as jest.Mock).mockClear();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  await render(<FinishSetup />);
  await fireEvent.changeText(screen.getByPlaceholderText('Full name'), 'Ada');
  await fireEvent.press(screen.getByRole('button', { name: 'Finish' }));
  await waitFor(() => expect(sendEmailVerification).toHaveBeenCalledWith(expect.objectContaining({ uid: 'u1' })));
  // A failed email must not look like a failed save.
  expect(screen.queryByRole('alert')).toBeNull();
});
