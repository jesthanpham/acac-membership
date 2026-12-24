import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { launchCameraAsync } from 'expo-image-picker';
import { createUserWithEmailAndPassword, deleteUser, sendEmailVerification } from 'firebase/auth';
import { setDoc, getDocFromServer } from 'firebase/firestore';
import { uploadPhoto } from '@/data/photos';
import { createAccount, saveProfile } from '@/data/users';
import * as timeout from '@/domain/timeout';
import SignUp from '../../../app/(auth)/sign-up';

jest.mock('expo-image-picker', () => ({
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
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
  getDocFromServer: jest.fn(async () => ({ exists: () => false, metadata: { hasPendingWrites: false } })),
  serverTimestamp: jest.fn(() => 'SERVER_TS'),
}));
jest.mock('@/domain/timeout', () => {
  const actual = jest.requireActual('@/domain/timeout');
  return { withTimeout: jest.fn((...a: Parameters<typeof actual.withTimeout>) => actual.withTimeout(...a)) };
});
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

  it.each([
    ['the upload', () => (uploadPhoto as jest.Mock).mockImplementationOnce(() => new Promise(() => {}))],
    ['saving the profile', () => (setDoc as jest.Mock).mockImplementationOnce(() => new Promise(() => {}))],
  ])('gives up after 30 s when %s hangs, and removes the half-made account', async (_n, arrange) => {
    jest.useFakeTimers();
    try {
      arrange();
      (deleteUser as jest.Mock).mockClear();
      const done = createAccount({ name: 'A', email: 'a@x.ca', password: 'password1', photo: new Blob(['p']) });
      const settled = jest.fn();
      done.then(settled, settled);
      await jest.advanceTimersByTimeAsync(29_000);
      expect(settled).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(1_000);
      await expect(done).rejects.toMatchObject({ code: 'app/save-timeout' });
      expect(deleteUser).toHaveBeenCalledWith({ uid: 'u1' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('saveProfile (also used by Finish setting up) gives up after 30 s', async () => {
    jest.useFakeTimers();
    try {
      (uploadPhoto as jest.Mock).mockImplementationOnce(() => new Promise(() => {}));
      const done = saveProfile({ uid: 'u1', name: 'A', email: 'a@x.ca', photo: new Blob(['p']) });
      const check = expect(done).rejects.toMatchObject({
        code: 'app/save-timeout',
      });
      await jest.advanceTimersByTimeAsync(30_000);
      await check;
    } finally {
      jest.useRealTimers();
    }
  });

  it('still sends the verification email when the account is kept after a save nobody could confirm', async () => {
    jest.useFakeTimers();
    try {
      // The profile write was on its way when time ran out, and the server never said whether it arrived.
      (setDoc as jest.Mock).mockImplementationOnce(() => new Promise(() => {}));
      (getDocFromServer as jest.Mock).mockImplementationOnce(() => new Promise(() => {}));
      (deleteUser as jest.Mock).mockClear();
      (sendEmailVerification as jest.Mock).mockClear();
      const done = createAccount({ name: 'A', email: 'a@x.ca', password: 'password1', photo: null });
      const check = expect(done).rejects.toMatchObject({ code: 'app/save-timeout', mayHaveSaved: true });
      await jest.advanceTimersByTimeAsync(40_000);
      await check;
      expect(deleteUser).not.toHaveBeenCalled();
      expect(sendEmailVerification).toHaveBeenCalledWith({ uid: 'u1' });
    } finally {
      jest.useRealTimers();
    }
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
    await fireEvent.changeText(screen.getByPlaceholderText('Password'), 'password1');
  };
  const takeSelfie = async () => {
    (launchCameraAsync as jest.Mock).mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file://s.jpg' }],
    });
    await fireEvent.press(screen.getByText('Take selfie'));
    await screen.findByText('Retake selfie');
  };

  const join = () => fireEvent.press(screen.getByRole('button', { name: 'Join ACAC' }));

  it('says what is missing next to each field on press, and clears each message once fixed', async () => {
    (createUserWithEmailAndPassword as jest.Mock).mockClear();
    await render(<SignUp />);
    expect(screen.queryByText('Enter your full name.')).toBeNull();
    await join();
    for (const text of ['Enter your full name.', 'Enter your email.', 'Use at least 8 characters.']) expect(await screen.findByText(text)).toBeTruthy();
    await fireEvent.changeText(screen.getByPlaceholderText('Full name'), 'Ada');
    expect(screen.queryByText('Enter your full name.')).toBeNull();
    await fireEvent.changeText(screen.getByPlaceholderText('Email'), 'ada@x');
    expect(screen.getByText("That doesn't look like an email address.")).toBeTruthy();
    expect(createUserWithEmailAndPassword).not.toHaveBeenCalled();
  });

  it('can be finished without a photo', async () => {
    (setDoc as jest.Mock).mockClear();
    (uploadPhoto as jest.Mock).mockClear();
    await render(<SignUp />);
    await fill();
    await join();
    await waitFor(() => expect(setDoc).toHaveBeenCalled());
    expect((setDoc as jest.Mock).mock.calls[0][1]).toMatchObject({ name: 'Ada Lovelace', photoPath: null, pendingPhotoPath: null });
    expect(uploadPhoto).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a picked photo can be removed again, to join without it', async () => {
    (uploadPhoto as jest.Mock).mockClear();
    (setDoc as jest.Mock).mockClear();
    await render(<SignUp />);
    await fill();
    expect(screen.queryByRole('button', { name: 'Remove photo' })).toBeNull();
    await takeSelfie();
    await fireEvent.press(screen.getByRole('button', { name: 'Remove photo' }));
    expect(screen.getByText('Take selfie')).toBeTruthy();
    await join();
    await waitFor(() => expect(setDoc).toHaveBeenCalled());
    expect(uploadPhoto).not.toHaveBeenCalled();
  });

  it('says what is stored and who can see it, before they join', async () => {
    await render(<SignUp />);
    expect(screen.getByText(/^We store your name, email, photo and the ACAC events you check in at\. Only ACAC execs can see them\./)).toBeTruthy();
  });

  it('Enter in the last field submits', async () => {
    (createUserWithEmailAndPassword as jest.Mock).mockClear();
    await render(<SignUp />);
    await fill();
    await fireEvent(screen.getByPlaceholderText('Password'), 'submitEditing');
    await waitFor(() => expect(createUserWithEmailAndPassword).toHaveBeenCalledTimes(1));
  });

  it('limits the name to 100 characters, the most the Firestore rules accept', async () => {
    await render(<SignUp />);
    expect(screen.getByPlaceholderText('Full name').props.maxLength).toBe(100);
  });

  it('submits with the email normalized', async () => {
    await render(<SignUp />);
    await fill();
    await takeSelfie();
    await fireEvent.press(screen.getByRole('button', { name: 'Join ACAC' }));
    await waitFor(() => expect(createUserWithEmailAndPassword).toHaveBeenCalled());
    expect(createUserWithEmailAndPassword).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'auth' }), 'ada@x.ca', 'password1');
  });

  it('shows the no-connection message when saving times out, and lets them retry', async () => {
    // The 30 s limit itself is tested with fake timers above; here it is shortened to keep real timers.
    const real = jest.requireActual('@/domain/timeout') as typeof timeout;
    (timeout.withTimeout as jest.Mock).mockImplementationOnce((p, _ms, makeError) => real.withTimeout(p, 20, makeError));
    (uploadPhoto as jest.Mock).mockImplementationOnce(() => new Promise(() => {}));
    await render(<SignUp />);
    await fill();
    await takeSelfie();
    await fireEvent.press(screen.getByRole('button', { name: 'Join ACAC' }));
    expect(await screen.findByText('Saving took too long. Check your connection and try again.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Join ACAC' })).toBeEnabled();
  });

  it('shows a human message when the email is already in use', async () => {
    (createUserWithEmailAndPassword as jest.Mock).mockRejectedValueOnce({ code: 'auth/email-already-in-use' });
    await render(<SignUp />);
    await fill();
    await takeSelfie();
    await fireEvent.press(screen.getByRole('button', { name: 'Join ACAC' }));
    expect(await screen.findByText('An account with this email already exists. Sign in instead.')).toBeTruthy();
  });
});
