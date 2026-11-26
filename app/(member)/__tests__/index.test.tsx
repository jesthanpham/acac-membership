import { act, render, screen } from '@testing-library/react-native';
import { claimImport, watchMyMemberships } from '@/data/memberships';
import { membershipYear } from '@/domain/membershipYear';
import { useSession } from '@/auth/useSession';
import { installFakeStorage } from '@/card/__tests__/fakeStorage';
import MemberHome from '../index';

jest.mock('@/auth/useSession', () => ({ useSession: jest.fn(), signOutNow: jest.fn() }));
jest.mock('@/data/memberships', () => ({
  fetchServerTime: jest.fn(async () => Date.now()),
  claimImport: jest.fn(async () => ({ claimed: false })),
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
  jest.clearAllMocks();
  (useSession as jest.Mock).mockReturnValue({ status: 'signed-in', uid: 'u1', user });
});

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
  let cb: (m: { year: string }[]) => void = () => {};
  (watchMyMemberships as jest.Mock).mockImplementation((_u, c) => {
    cb = c;
    return () => {};
  });
  await render(<MemberHome />);
  expect(claimImport).not.toHaveBeenCalled();
  await act(async () => cb([]));
  expect(claimImport).toHaveBeenCalledTimes(1);
  await act(async () => cb([]));
  expect(claimImport).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Pending payment')).toBeTruthy();
});

test('claimImport is not called for an active member', async () => {
  (watchMyMemberships as jest.Mock).mockImplementation((_u, c) => {
    c([{ year: membershipYear(new Date()) }]);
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
