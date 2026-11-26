import { sendEmailVerification } from 'firebase/auth';
import { auth } from '@/firebase';
import { isEmailVerified, refreshEmailVerified, resendVerificationEmail } from '../emailVerification';

jest.mock('@/firebase', () => ({ auth: { currentUser: null } }));
jest.mock('firebase/auth', () => ({ sendEmailVerification: jest.fn(async () => undefined) }));

const setUser = (u: object | null) => ((auth as { currentUser: unknown }).currentUser = u);

beforeEach(() => jest.clearAllMocks());

test('isEmailVerified reads the current user (no user: nothing to nag about)', () => {
  setUser(null);
  expect(isEmailVerified()).toBe(true);
  setUser({ emailVerified: false });
  expect(isEmailVerified()).toBe(false);
});

test('refreshEmailVerified reloads; still unverified -> false, no token refresh', async () => {
  const user = { emailVerified: false, reload: jest.fn(async () => {}), getIdToken: jest.fn() };
  setUser(user);
  expect(await refreshEmailVerified()).toBe(false);
  expect(user.reload).toHaveBeenCalled();
  expect(user.getIdToken).not.toHaveBeenCalled();
});

test('refreshEmailVerified: verified after reload -> forces a fresh ID token, then true', async () => {
  const user = {
    emailVerified: false,
    reload: jest.fn(async () => {
      user.emailVerified = true;
    }),
    getIdToken: jest.fn(async () => 'tok'),
  };
  setUser(user);
  expect(await refreshEmailVerified()).toBe(true);
  expect(user.getIdToken).toHaveBeenCalledWith(true);
});

test('refreshEmailVerified with no user is false', async () => {
  setUser(null);
  expect(await refreshEmailVerified()).toBe(false);
});

test('resendVerificationEmail sends to the current user', async () => {
  const user = { emailVerified: false };
  setUser(user);
  await resendVerificationEmail();
  expect(sendEmailVerification).toHaveBeenCalledWith(user);
});
