import { renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { useOnResume } from '../useOnResume';

let appStateCb: ((s: string) => void) | null = null;
const remove = jest.fn();

beforeEach(() => {
  appStateCb = null;
  remove.mockClear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_t, cb) => {
    appStateCb = cb as (s: string) => void;
    return { remove } as never;
  });
});

test('fires when the app becomes active (web: tab visible again), not when it goes to the background', async () => {
  const cb = jest.fn();
  await renderHook(() => useOnResume(cb));
  appStateCb!('background');
  expect(cb).not.toHaveBeenCalled();
  appStateCb!('active');
  expect(cb).toHaveBeenCalledTimes(1);
});

test('fires on window focus (web) and unsubscribes on unmount', async () => {
  const target = new EventTarget();
  const saved = (globalThis as any).window;
  (globalThis as any).window = target;
  try {
    const cb = jest.fn();
    const hook = await renderHook(() => useOnResume(cb));
    target.dispatchEvent(new Event('focus'));
    expect(cb).toHaveBeenCalledTimes(1);
    await hook.unmount();
    target.dispatchEvent(new Event('focus'));
    expect(cb).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalled();
  } finally {
    (globalThis as any).window = saved;
  }
});
