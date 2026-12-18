/**
 * A card left open across the membership year boundary (Sept 1, 00:00 Toronto = 04:00 UTC).
 * Time always moves in its own `act`, separate from anything else that re-renders the screen: a shared `act`
 * re-renders for another reason and hides a status that is never re-evaluated.
 */
import { act, render, screen } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { useSession } from '@/auth/useSession';
import { installFakeStorage } from '@/card/__tests__/fakeStorage';
import { claimedFor, claiming } from '@/card/claimState';
import { fetchServerTime, watchMyMemberships } from '@/data/memberships';
import MemberHome from '../../../app/(member)/index';

jest.mock('@/auth/useSession', () => ({ useSession: jest.fn(), signOutNow: jest.fn() }));
jest.mock('@/auth/emailVerification', () => ({
  isEmailVerified: jest.fn(() => true),
  refreshEmailVerified: jest.fn(async () => true),
  resendVerificationEmail: jest.fn(),
}));
jest.mock('@/data/memberships', () => ({
  fetchServerTime: jest.fn(),
  claimImport: jest.fn(async () => ({ claimed: false, reason: 'not-on-list' })),
  watchMyMemberships: jest.fn(),
}));
jest.mock('@/data/photos', () => ({ photoDownloadUrl: jest.fn(), urlToDataUrl: jest.fn() }));
jest.mock('react-native-qrcode-svg', () => ({ __esModule: true, default: () => null }));
// The clock and shimmer tick many times a second; they are not what is under test and make weeks slow to fake.
jest.mock('@/card/LiveClock', () => ({ LiveClock: () => null }));
jest.mock('@/card/Shimmer', () => ({ Shimmer: () => null }));

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const BOUNDARY = Date.parse('2027-09-01T04:00:00Z');

let appStateCbs: ((s: string) => void)[] = [];
const resume = () => act(async () => appStateCbs.forEach((cb) => cb('active')));
const advance = (ms: number) => act(async () => void jest.advanceTimersByTime(ms));

beforeEach(() => {
  jest.useFakeTimers();
  installFakeStorage();
  claimedFor.clear();
  claiming.clear();
  appStateCbs = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_t, cb) => {
    appStateCbs.push(cb as (s: string) => void);
    return { remove: jest.fn() } as never;
  });
  (useSession as jest.Mock).mockReturnValue({ status: 'signed-in', uid: 'u1', user: { name: 'Ann', photoPath: null } });
  (fetchServerTime as jest.Mock).mockImplementation(async () => Date.now());
  (watchMyMemberships as jest.Mock).mockImplementation((_uid, cb) => {
    cb([{ year: '2026-27' }], false);
    return () => {};
  });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

/** The card, open and settled at `ms`. The screen's own 5 s "still loading" timer re-renders it, so let that pass. */
const openAt = async (ms: number) => {
  jest.setSystemTime(ms - 10_000);
  await render(<MemberHome />);
  await advance(10_000);
};
const expectActive = () => expect(screen.getByText('ACTIVE')).toBeTruthy();
const expectExpired = () => {
  expect(screen.queryByText('ACTIVE')).toBeNull();
  expect(screen.getByText('Not active')).toBeTruthy();
};

test('an open card stops saying ACTIVE at midnight on September 1', async () => {
  await openAt(BOUNDARY - 10 * MINUTE);
  await advance(10 * MINUTE - 1000);
  expectActive();
  await advance(1000);
  expectExpired();
  expect(screen.getByText('2027–28')).toBeTruthy();
});

test('resuming after the boundary re-evaluates, even if the timer slept with the phone', async () => {
  await openAt(BOUNDARY - 10 * MINUTE);
  jest.setSystemTime(BOUNDARY + DAY); // moves the clock without running timers, like a suspended app
  expectActive();
  await resume();
  expectExpired();
});

test('a timer that slept is set again on resume', async () => {
  await openAt(BOUNDARY - 10 * DAY);
  jest.setSystemTime(BOUNDARY - MINUTE);
  await resume();
  expectActive();
  await advance(MINUTE);
  expectExpired();
});

test('opened months ahead: no delay is over the setTimeout limit, and it still flips on time', async () => {
  const setTimeoutSpy = jest.spyOn(globalThis, 'setTimeout');
  await openAt(BOUNDARY - 200 * DAY);
  for (let d = 0; d < 199; d++) await advance(DAY);
  expectActive();
  const delays = setTimeoutSpy.mock.calls.map(([, ms]) => ms ?? 0);
  expect(Math.max(...delays)).toBeLessThanOrEqual(2 ** 31 - 1);
  // About one wake-up every 24.8 days, not polling.
  expect(delays.filter((ms) => ms > DAY).length).toBeLessThanOrEqual(12);
  await advance(DAY);
  expectExpired();
});

test('the boundary follows the server clock, not the phone', async () => {
  (fetchServerTime as jest.Mock).mockImplementation(async () => Date.now() + 5 * MINUTE);
  await openAt(BOUNDARY - 10 * MINUTE);
  await advance(5 * MINUTE - 1000);
  expectActive();
  await advance(1000);
  expectExpired();
});

test('offline, a saved ACTIVE card also expires at the boundary', async () => {
  (useSession as jest.Mock).mockReturnValue({ status: 'loading', uid: 'u1', user: null });
  (watchMyMemberships as jest.Mock).mockImplementation(() => () => {});
  (fetchServerTime as jest.Mock).mockRejectedValue(new Error('offline'));
  localStorage.setItem(
    'acac.card.v1',
    JSON.stringify({ name: 'Ann', status: 'active', year: '2026-27', photoPath: null, photoDataUrl: null, qrValue: 'acac:m:u1', offsetMs: 0, savedAt: 1 }),
  );
  await openAt(BOUNDARY - 10 * MINUTE);
  await advance(10 * MINUTE - 1000);
  expectActive();
  await advance(1000);
  expectExpired();
});
