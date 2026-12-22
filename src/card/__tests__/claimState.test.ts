import { act, renderHook } from '@testing-library/react-native';
import { CLAIM_RETRY_MS, claimedFor, useClaimRetry } from '../claimState';

let mockResume = () => {};
jest.mock('@/ui/useOnResume', () => ({
  useOnResume: (cb: () => void) => {
    mockResume = cb;
  },
}));

const wait = (ms: number) => act(async () => void jest.advanceTimersByTime(ms));

beforeEach(() => {
  jest.useFakeTimers();
  claimedFor.clear();
});
afterEach(() => jest.useRealTimers());

test('forgets the last answer and counts up after a minute and when the app comes back', async () => {
  const { result } = await renderHook(() => useClaimRetry('u1', true));
  claimedFor.add('u1');
  await wait(CLAIM_RETRY_MS - 1);
  expect([result.current, claimedFor.has('u1')]).toEqual([0, true]);
  await wait(1);
  expect([result.current, claimedFor.has('u1')]).toEqual([1, false]);
  claimedFor.add('u1');
  await act(async () => mockResume());
  expect([result.current, claimedFor.has('u1')]).toEqual([2, false]);
});

test('leaves an active member alone', async () => {
  const { result } = await renderHook(() => useClaimRetry('u1', false));
  claimedFor.add('u1');
  await act(async () => mockResume());
  await wait(CLAIM_RETRY_MS);
  expect([result.current, claimedFor.has('u1')]).toEqual([0, true]);
});
