import { resetServerOffset, serverDate, setServerOffset } from '@/domain/serverClock';
import { isOwnRetry, isOwnUnconfirmed, markSeen, rememberUnconfirmed, resetTimedOutCheckIns, UNCONFIRMED_TTL_MS } from '../timedOutCheckIns';

const START = Date.parse('2026-10-15T23:00:00Z');
const at = (ms: number) => new Date(START + ms);
const retry = (over: object = {}) => isOwnRetry('e1', 'u1', { firstScannedAt: at(1000), scannedBy: 'exec1', execUid: 'exec1', ...over });

beforeEach(() => {
  jest.useFakeTimers({ now: START });
  resetServerOffset();
  resetTimedOutCheckIns();
});
afterEach(() => jest.useRealTimers());

test('a check-in this exec saved after our attempt began is our own retry', () => {
  expect(retry()).toBe(false);
  rememberUnconfirmed('e1', 'u1', START);
  expect(retry()).toBe(true);
});

test('one saved by another exec, or by nobody we know, is a real duplicate', () => {
  rememberUnconfirmed('e1', 'u1', START);
  expect(retry({ scannedBy: 'exec2' })).toBe(false);
  expect(retry({ scannedBy: undefined })).toBe(false);
  expect(retry({ scannedBy: undefined, execUid: null })).toBe(false);
  expect(retry({ scannedBy: '', execUid: '' })).toBe(false);
});

test('one saved well before our attempt is a real duplicate; a small clock difference is allowed', () => {
  rememberUnconfirmed('e1', 'u1', START);
  expect(retry({ firstScannedAt: at(-60_000) })).toBe(true);
  expect(retry({ firstScannedAt: at(-3 * 60_000) })).toBe(false);
});

test('forgets an attempt after 5 minutes, and a later one counts from its own start', () => {
  rememberUnconfirmed('e1', 'u1', START);
  jest.setSystemTime(START + UNCONFIRMED_TTL_MS - 1);
  expect(retry()).toBe(true);
  jest.setSystemTime(START + UNCONFIRMED_TTL_MS);
  expect(retry()).toBe(false);
  expect(isOwnUnconfirmed('e1', 'u1', at(1000))).toBe(false);
  rememberUnconfirmed('e1', 'u1', START + UNCONFIRMED_TTL_MS);
  expect(retry()).toBe(false); // saved 5 minutes before this attempt
  expect(retry({ firstScannedAt: at(UNCONFIRMED_TTL_MS) })).toBe(true);
});

test('repeated attempts keep the start of the first', () => {
  rememberUnconfirmed('e1', 'u1', START);
  rememberUnconfirmed('e1', 'u1', START + 4 * 60_000);
  expect(retry()).toBe(true);
});

test('once the exec has seen the result, another scan is a real duplicate', () => {
  rememberUnconfirmed('e1', 'u1', START);
  markSeen('e1', 'u1');
  rememberUnconfirmed('e1', 'u1', START);
  expect(retry()).toBe(false);
});

test('keeps events and members apart', () => {
  rememberUnconfirmed('e1', 'u2', START);
  rememberUnconfirmed('e2', 'u1', START);
  expect(retry()).toBe(false);
});

test('works on a phone whose clock is an hour off', () => {
  jest.setSystemTime(START - 60 * 60_000);
  setServerOffset(60 * 60_000);
  rememberUnconfirmed('e1', 'u1', serverDate().getTime());
  expect(retry()).toBe(true);
  expect(retry({ firstScannedAt: at(-3 * 60_000) })).toBe(false);
});
