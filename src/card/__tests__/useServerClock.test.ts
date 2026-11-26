import { act, renderHook } from '@testing-library/react-native';
import { fetchServerTime } from '@/data/memberships';
import { useServerClock } from '../useServerClock';

jest.mock('@/data/memberships', () => ({ fetchServerTime: jest.fn() }));

afterEach(() => jest.restoreAllMocks());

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
