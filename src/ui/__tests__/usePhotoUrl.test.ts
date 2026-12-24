import { act, renderHook } from '@testing-library/react-native';
import { photoObjectUrl } from '@/data/photos';
import { forgetPhoto, KEEP_MS, MAX_KEPT, resetPhotos, usePhotoUrl } from '../usePhotoUrl';

jest.mock('@/data/photos', () => ({ photoObjectUrl: jest.fn() }));
const load = photoObjectUrl as jest.Mock;
const revoke = jest.fn();

beforeEach(() => {
  jest.useFakeTimers();
  resetPhotos();
  revoke.mockClear();
  URL.revokeObjectURL = revoke;
  load.mockReset().mockImplementation(async (p: string) => `blob:${p}`);
});
afterEach(() => jest.useRealTimers());

const show = async (path: string) => {
  const hook = await renderHook(() => usePhotoUrl(path));
  await act(async () => {});
  return hook;
};
const advance = (ms: number) => act(async () => void jest.advanceTimersByTime(ms));

test('a row that comes back reuses the download, without a loading blink', async () => {
  const first = await show('a.jpg');
  await first.unmount();
  const phases: string[] = [];
  await renderHook(() => void phases.push(usePhotoUrl('a.jpg').phase));
  expect(new Set(phases)).toEqual(new Set(['ready']));
  expect(load).toHaveBeenCalledTimes(1);
});

test('is freed a while after the last one showing it is gone, not before', async () => {
  const one = await show('a.jpg');
  const two = await show('a.jpg');
  await one.unmount();
  await advance(KEEP_MS * 2);
  expect(revoke).not.toHaveBeenCalled();
  await two.unmount();
  await advance(KEEP_MS);
  expect(revoke.mock.calls).toEqual([['blob:a.jpg']]);
});

test('only so many unused photos are kept, and none on screen is freed', async () => {
  await show('shown.jpg');
  for (let i = 0; i < MAX_KEPT + 5; i++) await (await show(`${i}.jpg`)).unmount();
  expect(revoke.mock.calls.flat()).toContain('blob:0.jpg');
  expect(revoke).not.toHaveBeenCalledWith('blob:shown.jpg');
  expect(revoke).not.toHaveBeenCalledWith(`blob:${MAX_KEPT + 4}.jpg`);
});

test('a failure is not kept, so the next one tries again', async () => {
  load.mockRejectedValueOnce(new Error('offline'));
  const failed = await show('a.jpg');
  expect(failed.result.current.phase).toBe('failed');
  await failed.unmount();
  expect((await show('a.jpg')).result.current).toEqual({ phase: 'ready', url: 'blob:a.jpg' });
});

test('a forgotten photo is downloaded again', async () => {
  await show('a.jpg');
  forgetPhoto('a.jpg');
  await show('a.jpg');
  expect(load).toHaveBeenCalledTimes(2);
});
