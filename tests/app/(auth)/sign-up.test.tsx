import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { launchCameraAsync } from 'expo-image-picker';
import { createUserWithEmailAndPassword, deleteUser, sendEmailVerification } from 'firebase/auth';
import { setDoc } from 'firebase/firestore';
import { uploadPhoto } from '@/data/photos';
import { createAccount } from '@/data/users';
import SignUp from '../../../app/(auth)/sign-up';

jest.mock('expo-image-picker', () => ({
  launchCameraAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  CameraType: { front: 'front' },
}));
jest.mock('@/firebase', () => ({ auth: { name: 'auth', currentUser: { uid: 'u1' } }, db: { name: 'db' }, storage: {} }));
jest.mock('firebase/auth', () => ({
  createUserWithEmailAndPassword: jest.fn(async () => ({ user: { uid: 'u1' } })),
  sendEmailVerification: jest.fn(async () => undefined),
  deleteUser: jest.fn(async () => undefined),
}));
jest.mock('firebase/firestore', () => ({
  doc: jest.fn((_db: unknown, ...p: string[]) => ({ path: p.join('/') })),
  setDoc: jest.fn(async () => undefined),
  serverTimestamp: jest.fn(() => 'SERVER_TS'),
}));
jest.mock('@/data/photos', () => ({
  preparePhoto: jest.fn(async () => new Blob(['p'])),
  uploadPhoto: jest.fn(async () => 'photos/u1/1.jpg'),
}));

describe('createAccount', () => {
  it('creates the user, uploads the photo, writes the user doc and verifies', async () => {
    const photo = new Blob(['p']);
    await createAccount({ name: '  Ada Lovelace ', email: 'ada@x.ca', password: 'password1', photo });

    expect(createUserWithEmailAndPassword).toHaveBeenCalledWith(expect.objectContaining({ name: 'auth' }), 'ada@x.ca', 'password1');
    expect(uploadPhoto).toHaveBeenCalledWith('u1', photo);
    expect(setDoc).toHaveBeenCalledWith(
      { path: 'users/u1' },
      {
        name: 'Ada Lovelace',
        searchName: 'ada lovelace',
        email: 'ada@x.ca',
        role: 'member',
        photoPath: null,
        pendingPhotoPath: 'photos/u1/1.jpg',
        createdAt: 'SERVER_TS',
      },
    );
    expect(sendEmailVerification).toHaveBeenCalledWith({ uid: 'u1' });
  });

  it('does not call claimImport (the layout does)', () => {
    expect(jest.requireMock('@/data/photos')).not.toHaveProperty('claimImport');
  });

  it.each([
    ['upload', () => (uploadPhoto as jest.Mock).mockRejectedValueOnce(new Error('upload'))],
    ['setDoc', () => (setDoc as jest.Mock).mockRejectedValueOnce(new Error('setDoc'))],
  ])('deletes the new auth user and rethrows when %s fails', async (_n, arrange) => {
    arrange();
    (deleteUser as jest.Mock).mockClear();
    await expect(
      createAccount({ name: 'A', email: 'a@x.ca', password: 'password1', photo: new Blob(['p']) }),
    ).rejects.toThrow();
    expect(deleteUser).toHaveBeenCalledWith({ uid: 'u1' });
  });

  it('still rethrows the original error if deleting the user fails', async () => {
    (uploadPhoto as jest.Mock).mockRejectedValueOnce(new Error('upload'));
    (deleteUser as jest.Mock).mockRejectedValueOnce(new Error('del'));
    await expect(
      createAccount({ name: 'A', email: 'a@x.ca', password: 'password1', photo: new Blob(['p']) }),
    ).rejects.toThrow('upload');
  });

  it('keeps the account when only the verification email fails', async () => {
    (sendEmailVerification as jest.Mock).mockRejectedValueOnce(new Error('mail'));
    (deleteUser as jest.Mock).mockClear();
    await expect(
      createAccount({ name: 'A', email: 'a@x.ca', password: 'password1', photo: new Blob(['p']) }),
    ).resolves.toBeUndefined();
    expect(deleteUser).not.toHaveBeenCalled();
  });
});

describe('SignUp screen', () => {
  const fill = async () => {
    await fireEvent.changeText(screen.getByPlaceholderText('Full name'), 'Ada Lovelace');
    await fireEvent.changeText(screen.getByPlaceholderText('Email'), ' Ada@X.CA ');
    await fireEvent.changeText(screen.getByPlaceholderText('Password (8+ characters)'), 'password1');
  };
  const takeSelfie = async () => {
    (launchCameraAsync as jest.Mock).mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file://s.jpg' }],
    });
    await fireEvent.press(screen.getByText('Take selfie'));
    await screen.findByText('Retake selfie');
  };

  it('disables Create account until name, valid email, 8+ char password and photo are present', async () => {
    await render(<SignUp />);
    const button = () => screen.getByRole('button', { name: 'Create account' });
    expect(button()).toBeDisabled();
    await fill();
    expect(button()).toBeDisabled();
    await takeSelfie();
    expect(button()).toBeEnabled();
    await fireEvent.changeText(screen.getByPlaceholderText('Password (8+ characters)'), 'short');
    expect(button()).toBeDisabled();
  });

  it('submits with the email normalized', async () => {
    await render(<SignUp />);
    await fill();
    await takeSelfie();
    await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(createUserWithEmailAndPassword).toHaveBeenCalled());
    expect(createUserWithEmailAndPassword).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'auth' }), 'ada@x.ca', 'password1');
  });

  it('shows a human message when the email is already in use', async () => {
    (createUserWithEmailAndPassword as jest.Mock).mockRejectedValueOnce({ code: 'auth/email-already-in-use' });
    await render(<SignUp />);
    await fill();
    await takeSelfie();
    await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('An account with this email already exists. Sign in instead.')).toBeTruthy();
  });
});
