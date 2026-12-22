import { act, renderHook } from '@testing-library/react-native';
import { COUNT_EVERY_MS, useCheckInCount } from '../useCheckInCount';

const mockCount = jest.fn();
jest.mock('@/firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
  collection: (_db: unknown, ...path: string[]) => path.join('/'),
  getCountFromServer: (path: string) => mockCount(path),
}));
const is = (count: number) => ({ data: () => ({ count }) });

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  mockCount.mockReset();
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('counts this event, and picks up other doors by itself', async () => {
  mockCount.mockImplementation(async (path: string) => is(path === 'events/ev1/checkins' ? 5 : 0));
  const { result } = await renderHook(() => useCheckInCount('ev1'));
  await act(async () => {});
  expect(result.current.count).toBe(5);
  mockCount.mockResolvedValue(is(8));
  await act(async () => void jest.advanceTimersByTime(COUNT_EVERY_MS));
  expect(result.current.count).toBe(8);
});

test('keeps the last count when a refresh fails', async () => {
  mockCount.mockResolvedValue(is(5));
  const { result } = await renderHook(() => useCheckInCount('ev1'));
  await act(async () => {});
  mockCount.mockRejectedValue(new Error('offline'));
  await act(async () => result.current.refresh());
  expect(result.current.count).toBe(5);
});

test('a slow old answer does not replace a newer one', async () => {
  let slow!: (v: unknown) => void;
  mockCount.mockReturnValueOnce(new Promise((r) => (slow = r))).mockResolvedValueOnce(is(6));
  const { result } = await renderHook(() => useCheckInCount('ev1'));
  await act(async () => result.current.refresh());
  await act(async () => slow(is(5)));
  expect(result.current.count).toBe(6);
});
