import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { isEmailVerified, refreshEmailVerified, resendVerificationEmail } from '@/auth/emailVerification';
import { claimImport, watchMyMemberships } from '@/data/memberships';
import { membershipYear } from '@/domain/membershipYear';
import { signOutNow, useSession } from '@/auth/useSession';
import { installFakeStorage } from '@/card/__tests__/fakeStorage';
import { claimedFor, claiming } from '@/card/claimState';
import MemberHome from '../../../app/(member)/index';

jest.mock('@/auth/useSession', () => ({ useSession: jest.fn(), signOutNow: jest.fn() }));
let mockResume: () => void = () => {};
jest.mock('@/ui/useOnResume', () => ({
  useOnResume: (cb: () => void) => {
    mockResume = cb;
  },
}));
jest.mock('@/auth/emailVerification', () => ({
  isEmailVerified: jest.fn(() => true),
  refreshEmailVerified: jest.fn(async () => false),
  resendVerificationEmail: jest.fn(async () => {}),
}));
jest.mock('@/data/memberships', () => ({
  fetchServerTime: jest.fn(async () => Date.now()),
  claimImport: jest.fn(async () => ({ claimed: false, reason: 'not-on-list' })),
  watchMyMemberships: jest.fn(() => () => {}),
}));
jest.mock('@/data/photos', () => ({
  photoDownloadUrl: jest.fn(async () => 'https://x/p.jpg'),
  urlToDataUrl: jest.fn(async () => 'data:image/jpeg;base64,AAA'),
}));
jest.mock('react-native-qrcode-svg', () => ({ __esModule: true, default: () => null }));

const user = { name: 'Ann', photoPath: 'photos/u1/1.jpg', pendingPhotoPath: null };

beforeEach(() => {
  installFakeStorage();
  claimedFor.clear();
  claiming.clear();
  (watchMyMemberships as jest.Mock).mockImplementation(() => () => {});
  jest.clearAllMocks();
  (useSession as jest.Mock).mockReturnValue({ status: 'signed-in', uid: 'u1', user });
  (isEmailVerified as jest.Mock).mockReturnValue(true);
  (refreshEmailVerified as jest.Mock).mockResolvedValue(false);
  (claimImport as jest.Mock).mockResolvedValue({ claimed: false, reason: 'not-on-list' });
});

/** Capture the memberships listener so a test can push server snapshots. */
const captureMemberships = () => {
  const ref: { push: (m: { year: string }[], fromCache: boolean) => void } = { push: () => {} };
  (watchMyMemberships as jest.Mock).mockImplementation((_u, c) => {
    ref.push = c;
    return () => {};
  });
  return ref;
};

test('with no snapshot and no memberships it asks to connect', async () => {
  jest.useFakeTimers();
  await render(<MemberHome />);
  await act(async () => {
    jest.advanceTimersByTime(6000);
  });
  expect(screen.getByText('Connect to the internet once to load your card.')).toBeTruthy();
  jest.useRealTimers();
});

test('claimImport runs when memberships loaded and not active, once', async () => {
  let cb: (m: { year: string }[], fromCache: boolean) => void = () => {};
  (watchMyMemberships as jest.Mock).mockImplementation((_u, c) => {
    cb = c;
    return () => {};
  });
  await render(<MemberHome />);
  expect(claimImport).not.toHaveBeenCalled();
  await act(async () => cb([], false));
  expect(claimImport).toHaveBeenCalledTimes(1);
  await act(async () => cb([], false));
  expect(claimImport).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Pending payment')).toBeTruthy();
});

test('claimImport is not called for an active member', async () => {
  (watchMyMemberships as jest.Mock).mockImplementation((_u, c) => {
    c([{ year: membershipYear(new Date()) }], false);
    return () => {};
  });
  await render(<MemberHome />);
  expect(screen.getByText('ACTIVE')).toBeTruthy();
  expect(claimImport).not.toHaveBeenCalled();
});

test('an active snapshot from a past year shows Not active offline, no shimmer', async () => {
  (watchMyMemberships as jest.Mock).mockImplementation(() => () => {});
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-10-15T16:00:00Z'));
  localStorage.setItem(
    'acac.card.v1',
    JSON.stringify({ name: 'Ann', status: 'active', year: '2025-26', photoDataUrl: null, qrValue: 'acac:m:u1', offsetMs: 0, savedAt: 1 }),
  );
  await render(<MemberHome />);
  expect(screen.getByText('Not active')).toBeTruthy();
  expect(screen.queryByText('ACTIVE')).toBeNull();
  expect(screen.queryByTestId('shimmer')).toBeNull();
  jest.useRealTimers();
});

const snapJson = (o: object) =>
  JSON.stringify({ name: 'Ann', status: 'active', year: '2026-27', photoPath: null, photoDataUrl: null, qrValue: 'acac:m:u1', offsetMs: 0, savedAt: 1, ...o });

test('offline with an approved photo but no saved bytes shows a placeholder, not Photo pending', async () => {
  localStorage.setItem('acac.card.v1', snapJson({ photoPath: 'photos/u1/1.jpg' }));
  await render(<MemberHome />);
  expect(screen.queryByText('Photo pending')).toBeNull();
  expect(screen.queryByLabelText('Member photo')).toBeNull();
  expect(screen.getByText('Ann')).toBeTruthy();
});

test('offline with no approved photo shows Photo pending', async () => {
  localStorage.setItem('acac.card.v1', snapJson({}));
  await render(<MemberHome />);
  expect(screen.getByText('Photo pending')).toBeTruthy();
});

test('a matching snapshot photo is used even when a live URL exists', async () => {
  localStorage.setItem('acac.card.v1', snapJson({ photoPath: 'photos/u1/1.jpg', photoDataUrl: 'data:image/jpeg;base64,SNAP' }));
  (jest.requireMock('@/data/photos').urlToDataUrl as jest.Mock).mockImplementation(() => new Promise(() => {}));
  (watchMyMemberships as jest.Mock).mockImplementation((_u, c) => {
    c([], false);
    return () => {};
  });
  await render(<MemberHome />);
  await act(async () => {});
  expect(screen.getByLabelText('Member photo').props.source.uri).toBe('data:image/jpeg;base64,SNAP');
});

test('a failed claimImport is retried on the next server snapshot', async () => {
  (claimImport as jest.Mock).mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ claimed: false, reason: 'not-on-list' });
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  let cb: (m: { year: string }[], fromCache: boolean) => void = () => {};
  (watchMyMemberships as jest.Mock).mockImplementation((_u, c) => {
    cb = c;
    return () => {};
  });
  await render(<MemberHome />);
  await act(async () => cb([], false));
  expect(claimImport).toHaveBeenCalledTimes(1);
  await act(async () => cb([], false));
  expect(claimImport).toHaveBeenCalledTimes(2);
  await act(async () => cb([], false));
  expect(claimImport).toHaveBeenCalledTimes(2);
});

test('no claim while memberships are cache-only', async () => {
  let cb: (m: { year: string }[], fromCache: boolean) => void = () => {};
  (watchMyMemberships as jest.Mock).mockImplementation((_u, c) => {
    cb = c;
    return () => {};
  });
  await render(<MemberHome />);
  await act(async () => cb([{ year: '2025-26' }], true));
  expect(claimImport).not.toHaveBeenCalled();
});

test('Sign out goes through signOutNow (which clears the card snapshot)', async () => {
  localStorage.setItem('acac.card.v1', snapJson({}));
  await render(<MemberHome />);
  fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
  expect(signOutNow).toHaveBeenCalled();
});

test('with the profile still loading (user null) a matching snapshot shows the card', async () => {
  (useSession as jest.Mock).mockReturnValue({ status: 'loading', uid: 'u1', user: null });
  localStorage.setItem('acac.card.v1', snapJson({}));
  await render(<MemberHome />);
  expect(screen.getByText('Ann')).toBeTruthy();
  expect(screen.getByText('ACTIVE')).toBeTruthy();
});

const INBOX = "Check your inbox to confirm your email. If you paid last year's list, your card activates automatically.";

describe('email verification and the import claim', () => {
  test.each([
    ['claimed', { claimed: true }],
    ['not-on-list', { claimed: false, reason: 'not-on-list' }],
    ['already-claimed', { claimed: false, reason: 'already-claimed' }],
  ])('a %s answer marks the claim done for this open', async (_n, answer) => {
    (claimImport as jest.Mock).mockResolvedValue(answer);
    const m = captureMemberships();
    await render(<MemberHome />);
    await act(async () => m.push([], false));
    await act(async () => m.push([], false));
    await act(async () => mockResume());
    expect(claimImport).toHaveBeenCalledTimes(1);
  });

  test('a not-verified answer stays retryable on the next server snapshot', async () => {
    (claimImport as jest.Mock).mockResolvedValue({ claimed: false, reason: 'not-verified' });
    const m = captureMemberships();
    await render(<MemberHome />);
    await act(async () => m.push([], false));
    await act(async () => m.push([], false));
    expect(claimImport).toHaveBeenCalledTimes(2);
  });

  test('unverified and not active: shows the inbox message and Resend email', async () => {
    (isEmailVerified as jest.Mock).mockReturnValue(false);
    const m = captureMemberships();
    await render(<MemberHome />);
    await act(async () => m.push([], false));
    expect(screen.getByText(INBOX)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Resend email' })).toBeTruthy();
  });

  test('no inbox message when verified, or when the card is already active', async () => {
    const m = captureMemberships();
    await render(<MemberHome />);
    await act(async () => m.push([], false));
    expect(screen.queryByText(INBOX)).toBeNull();

    (isEmailVerified as jest.Mock).mockReturnValue(false);
    (watchMyMemberships as jest.Mock).mockImplementation((_u, c) => {
      c([{ year: membershipYear(new Date()) }], false);
      return () => {};
    });
    await render(<MemberHome />);
    expect(screen.getByText('ACTIVE')).toBeTruthy();
    expect(screen.queryByText(INBOX)).toBeNull();
  });

  test('Resend email sends, then waits 60 s before it can send again', async () => {
    jest.useFakeTimers();
    try {
      (isEmailVerified as jest.Mock).mockReturnValue(false);
      const m = captureMemberships();
      await render(<MemberHome />);
      await act(async () => m.push([], false));
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Resend email' })));
      expect(resendVerificationEmail).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Sent. Check your inbox, and your spam folder.')).toBeTruthy();
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Resend email' })));
      expect(resendVerificationEmail).toHaveBeenCalledTimes(1);
      await act(async () => {
        jest.advanceTimersByTime(60_000);
      });
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Resend email' })));
      expect(resendVerificationEmail).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  test('a failed resend shows a human message', async () => {
    (isEmailVerified as jest.Mock).mockReturnValue(false);
    (resendVerificationEmail as jest.Mock).mockRejectedValueOnce({ code: 'auth/too-many-requests' });
    const m = captureMemberships();
    await render(<MemberHome />);
    await act(async () => m.push([], false));
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Resend email' })));
    expect(screen.getByText('Too many tries. Wait a minute and try again.')).toBeTruthy();
  });

  test('on open, an unverified member is re-checked; once verified the claim runs again', async () => {
    (isEmailVerified as jest.Mock).mockReturnValue(false);
    (claimImport as jest.Mock).mockResolvedValueOnce({ claimed: false, reason: 'not-verified' }).mockResolvedValue({ claimed: true });
    const m = captureMemberships();
    await render(<MemberHome />);
    expect(refreshEmailVerified).toHaveBeenCalledTimes(1); // app open
    await act(async () => m.push([], false));
    expect(claimImport).toHaveBeenCalledTimes(1);
    expect(screen.getByText(INBOX)).toBeTruthy();

    // Still unverified on focus: no new claim.
    await act(async () => mockResume());
    expect(refreshEmailVerified).toHaveBeenCalledTimes(2);
    expect(claimImport).toHaveBeenCalledTimes(1);

    // They clicked the link in their mail app and come back.
    (refreshEmailVerified as jest.Mock).mockResolvedValue(true);
    await act(async () => mockResume());
    expect(claimImport).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(INBOX)).toBeNull();
  });

  test('a verify that lands while a claim is in flight still claims afterwards', async () => {
    (isEmailVerified as jest.Mock).mockReturnValue(false);
    let finishFirst: (v: object) => void = () => {};
    (claimImport as jest.Mock)
      .mockImplementationOnce(() => new Promise((r) => (finishFirst = r)))
      .mockResolvedValue({ claimed: true });
    const m = captureMemberships();
    await render(<MemberHome />);
    await act(async () => m.push([], false));
    (refreshEmailVerified as jest.Mock).mockResolvedValue(true);
    await act(async () => mockResume());
    expect(claimImport).toHaveBeenCalledTimes(1);
    await act(async () => finishFirst({ claimed: false, reason: 'not-verified' }));
    expect(claimImport).toHaveBeenCalledTimes(2);
  });

  test('a verified member who is already done is not re-checked on focus', async () => {
    const m = captureMemberships();
    await render(<MemberHome />);
    await act(async () => m.push([], false));
    (refreshEmailVerified as jest.Mock).mockClear();
    await act(async () => mockResume());
    expect(refreshEmailVerified).not.toHaveBeenCalled();
  });
});

test("the saved card remembers an exec's role, so a reload can restore exec pages before the profile loads", async () => {
  (useSession as jest.Mock).mockReturnValue({ status: 'signed-in', uid: 'u1', user: { ...user, role: 'exec' } });
  (watchMyMemberships as jest.Mock).mockImplementation((_u, c) => {
    c([{ year: membershipYear(new Date()) }], false);
    return () => {};
  });
  await render(<MemberHome />);
  expect(JSON.parse(localStorage.getItem('acac.card.v1') as string).exec).toBe(true);
});
