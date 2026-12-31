import { deleteUser, sendEmailVerification } from 'firebase/auth';
import { getDocFromServer, setDoc } from 'firebase/firestore';
import { uploadPhoto } from '../photos';
import { createAccount, saveProfile, SaveTimeoutError } from '../users';

jest.mock('@/firebase', () => ({ auth: { currentUser: { uid: 'u1' } }, db: {} }));
jest.mock('firebase/auth', () => ({
  createUserWithEmailAndPassword: jest.fn(async () => ({ user: { uid: 'u1' } })),
  sendEmailVerification: jest.fn(async () => {}),
  deleteUser: jest.fn(async () => {}),
}));
jest.mock('firebase/firestore', () => ({ doc: jest.fn(), setDoc: jest.fn(), getDocFromServer: jest.fn(), serverTimestamp: jest.fn() }));
jest.mock('../photos', () => ({ uploadPhoto: jest.fn() }));

const input = { name: 'Ann', email: 'a@x.ca', password: 'password1', photo: new Blob(['p']) };
const server = (exists: boolean, hasPendingWrites = false) =>
  (getDocFromServer as jest.Mock).mockResolvedValue({ exists: () => exists, metadata: { hasPendingWrites } });
const never = () => new Promise(() => {});
/** Runs createAccount for `ms` and says how it ended. */
const outcome = async (ms: number) => {
  const done = createAccount(input).then(() => 'created', (e) => e);
  await jest.advanceTimersByTimeAsync(ms);
  return done;
};

beforeEach(() => {
  jest.resetAllMocks();
  const { createUserWithEmailAndPassword } = jest.requireMock('firebase/auth');
  createUserWithEmailAndPassword.mockResolvedValue({ user: { uid: 'u1' } });
  (uploadPhoto as jest.Mock).mockResolvedValue('photos/u1/1.jpg');
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

describe('when saving the profile takes over 30 s', () => {
  it('keeps the account and carries on if the server has the profile', async () => {
    (setDoc as jest.Mock).mockImplementation(never);
    server(true);
    expect(await outcome(30_000)).toBe('created');
    expect(deleteUser).not.toHaveBeenCalled();
    expect(sendEmailVerification).toHaveBeenCalled();
  });
  it('removes the account if the server says there is no profile', async () => {
    (setDoc as jest.Mock).mockImplementation(never);
    server(false);
    expect(await outcome(30_000)).toMatchObject({ code: 'app/save-timeout', mayHaveSaved: false });
    expect(deleteUser).toHaveBeenCalled();
  });
  it('keeps the account if the server cannot be asked', async () => {
    (setDoc as jest.Mock).mockImplementation(never);
    (getDocFromServer as jest.Mock).mockRejectedValue(new Error('unavailable'));
    expect(await outcome(30_000)).toMatchObject({ code: 'app/save-timeout', mayHaveSaved: true });
    expect(deleteUser).not.toHaveBeenCalled();
  });
  it('does not take its own unsent write for a saved one', async () => {
    (setDoc as jest.Mock).mockImplementation(never);
    server(true, true);
    expect(await outcome(40_000)).toMatchObject({ mayHaveSaved: true });
    expect(deleteUser).not.toHaveBeenCalled();
  });
  it('succeeds if the write is confirmed while checking', async () => {
    (setDoc as jest.Mock).mockImplementation(() => new Promise<void>((r) => setTimeout(r, 33_000)));
    server(true, true);
    expect(await outcome(33_000)).toBe('created');
  });
});

it('never writes a profile once a slow upload was given up on', async () => {
  let uploaded!: (path: string) => void;
  (uploadPhoto as jest.Mock).mockReturnValue(new Promise((r) => (uploaded = r)));
  expect(await outcome(30_000)).toBeInstanceOf(SaveTimeoutError);
  expect(deleteUser).toHaveBeenCalled();
  uploaded('photos/u1/1.jpg');
  await jest.advanceTimersByTimeAsync(1000);
  expect(setDoc).not.toHaveBeenCalled();
});

it('removes the account at once when the server refuses the profile', async () => {
  (setDoc as jest.Mock).mockRejectedValue(new Error('permission-denied'));
  expect(await outcome(0)).toMatchObject({ message: 'permission-denied' });
  expect(deleteUser).toHaveBeenCalled();
});

it('saveProfile resolves if the profile landed late', async () => {
  (setDoc as jest.Mock).mockImplementation(never);
  server(true);
  const done = expect(saveProfile({ uid: 'u1', ...input })).resolves.toBeUndefined();
  await jest.advanceTimersByTimeAsync(30_000);
  await done;
});

it('signs up without a photo: nothing is uploaded and the profile says none is waiting', async () => {
  (setDoc as jest.Mock).mockResolvedValue(undefined);
  await createAccount({ ...input, photo: null });
  expect(uploadPhoto).not.toHaveBeenCalled();
  expect((setDoc as jest.Mock).mock.calls[0][1]).toMatchObject({ name: 'Ann', photoPath: null, pendingPhotoPath: null });
});

it('without a photo, a save the server never got still removes the account', async () => {
  (setDoc as jest.Mock).mockImplementation(never);
  server(false);
  const done = createAccount({ ...input, photo: null }).catch((e) => e);
  await jest.advanceTimersByTimeAsync(30_000);
  expect(await done).toMatchObject({ code: 'app/save-timeout', mayHaveSaved: false });
  expect(deleteUser).toHaveBeenCalled();
});

it('says to leave the Wi-Fi when it has made too many accounts, and leaves other failures as they are', async () => {
  const { createUserWithEmailAndPassword } = jest.requireMock('firebase/auth');
  for (const [code, shown] of [
    ['auth/too-many-requests', 'app/sign-up-limit'],
    ['auth/quota-exceeded', 'app/sign-up-limit'],
    ['auth/email-already-in-use', 'auth/email-already-in-use'],
  ]) {
    createUserWithEmailAndPassword.mockRejectedValueOnce({ code });
    expect(await outcome(0)).toMatchObject({ code: shown });
  }
  expect(setDoc).not.toHaveBeenCalled();
});
