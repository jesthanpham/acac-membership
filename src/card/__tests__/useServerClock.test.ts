import { act, renderHook } from '@testing-library/react-native';
import { fetchServerTime } from '@/data/memberships';
import { hasServerOffset, resetServerOffset, serverDate } from '@/domain/serverClock';
import { useServerClock } from '../useServerClock';

const mockScreens = new Map<string, () => void>();
const mockResume = () => mockScreens.forEach((cb) => cb());
jest.mock('@/ui/useOnResume', () => ({
  useOnResume: (cb: () => void) => {
    mockScreens.set(jest.requireActual('react').useId(), cb);
  },
}));

jest.mock('@/data/memberships', () => ({ fetchServerTime: jest.fn() }));

beforeEach(() => {
  mockScreens.clear();
  resetServerOffset();
  (fetchServerTime as jest.Mock).mockReset();
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('computes the offset from the server time and round trip', async () => {
  const nows = [1000, 1200];
  jest.spyOn(Date, 'now').mockImplementation(() => nows.shift() ?? 1200);
  (fetchServerTime as jest.Mock).mockResolvedValue(61100);
  const { result } = await renderHook(() => useServerClock(0));
  await act(async () => {});
  expect(result.current).toBe(60000); // 61100 - (1000+1200)/2
});

test('falls back to the cached offset when the server is unreachable', async () => {
  (fetchServerTime as jest.Mock).mockRejectedValue(new Error('offline'));
  const { result } = await renderHook(() => useServerClock(777));
  await act(async () => {});
  expect(result.current).toBe(777);
});

test('defaults to 0 with no cache', async () => {
  (fetchServerTime as jest.Mock).mockRejectedValue(new Error('offline'));
  const { result } = await renderHook(() => useServerClock());
  await act(async () => {});
  expect(result.current).toBe(0);
});

test('follows a cached offset that only becomes known after mount', async () => {
  (fetchServerTime as jest.Mock).mockRejectedValue(new Error('offline'));
  const { result, rerender } = await renderHook(({ cached }: { cached: number }) => useServerClock(cached), {
    initialProps: { cached: 0 },
  });
  await act(async () => {});
  await rerender({ cached: 4242 });
  expect(result.current).toBe(4242);
});

test('the server offset wins over a later cached value', async () => {
  const nows = [1000, 1200];
  jest.spyOn(Date, 'now').mockImplementation(() => nows.shift() ?? 1200);
  (fetchServerTime as jest.Mock).mockResolvedValue(61100);
  const { result, rerender } = await renderHook(({ cached }: { cached: number }) => useServerClock(cached), {
    initialProps: { cached: 0 },
  });
  await act(async () => {});
  await rerender({ cached: 4242 });
  expect(result.current).toBe(60000);
});

describe('asking again', () => {
  const START = Date.parse('2026-10-15T16:00:00Z');
  const wait = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
  /** The server is `ahead` ms ahead of the device. */
  const answer = (ahead: number) => (fetchServerTime as jest.Mock).mockImplementation(async () => Date.now() + ahead);
  beforeEach(() => jest.useFakeTimers({ now: START }));

  test('retries a failure, and the answer also sets serverDate()', async () => {
    (fetchServerTime as jest.Mock).mockRejectedValue(new Error('offline'));
    const { result } = await renderHook(() => useServerClock(5));
    await wait(0);
    expect(hasServerOffset()).toBe(false);
    answer(3_600_000);
    await wait(2000);
    expect(result.current).toBe(3_600_000);
    expect(serverDate().getTime()).toBe(START + 2000 + 3_600_000);
  });

  test('asks again when the app comes back, and keeps the last offset if that fails', async () => {
    answer(1000);
    const { result } = await renderHook(() => useServerClock());
    await wait(0);
    expect(result.current).toBe(1000);
    answer(90_000);
    await act(async () => mockResume());
    expect(result.current).toBe(90_000);
    (fetchServerTime as jest.Mock).mockRejectedValue(new Error('offline'));
    await act(async () => mockResume());
    expect(result.current).toBe(90_000);
  });

  test('ignores an answer that took so long it says nothing about the time', async () => {
    (fetchServerTime as jest.Mock).mockImplementationOnce(() => new Promise((r) => setTimeout(() => r(START), 60_000)));
    const { result } = await renderHook(() => useServerClock(7));
    answer(1000);
    await wait(21_000);
    expect(result.current).toBe(7);
    await wait(1000);
    expect(result.current).toBe(1000);
    await wait(60_000);
    expect(result.current).toBe(1000);
  });

  test('stops asking once unmounted', async () => {
    (fetchServerTime as jest.Mock).mockRejectedValue(new Error('offline'));
    const { unmount } = await renderHook(() => useServerClock());
    await wait(0);
    await unmount();
    await wait(600_000);
    expect(fetchServerTime).toHaveBeenCalledTimes(1);
  });

  test('two screens share one question, on opening and on coming back, and one answer', async () => {
    answer(1000);
    const useBoth = () => [useServerClock(), useServerClock(5)];
    const { result } = await renderHook(useBoth);
    await wait(0);
    expect(result.current).toEqual([1000, 1000]);
    expect(fetchServerTime).toHaveBeenCalledTimes(1);
    answer(2000);
    await act(async () => mockResume());
    expect(result.current).toEqual([2000, 2000]);
    expect(fetchServerTime).toHaveBeenCalledTimes(2);
  });

  test('a screen opened later uses the answer already there; closing it leaves the other one asking', async () => {
    answer(1000);
    await renderHook(() => useServerClock());
    await wait(0);
    const later = await renderHook(() => useServerClock(5));
    expect(later.result.current).toBe(1000);
    expect(fetchServerTime).toHaveBeenCalledTimes(1);
    (fetchServerTime as jest.Mock).mockRejectedValueOnce(new Error('offline'));
    await act(async () => mockResume());
    await later.unmount();
    await wait(2000);
    expect(fetchServerTime).toHaveBeenCalledTimes(3);
  });
});
