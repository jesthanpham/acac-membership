import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { claimImport, watchMyMemberships } from '@/data/memberships';
import { membershipYear } from '@/domain/membershipYear';
import { signOutNow, useSession } from '@/auth/useSession';
import { installFakeStorage } from '@/card/__tests__/fakeStorage';
import { claimedFor, claiming } from '@/card/claimState';
import MemberHome from '../../../app/(member)/index';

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
  claimedFor.clear();
  claiming.clear();
  (watchMyMemberships as jest.Mock).mockImplementation(() => () => {});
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
  (claimImport as jest.Mock).mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ claimed: false });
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
