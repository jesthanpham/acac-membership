import { act, renderHook } from '@testing-library/react-native';
import { fakeBrowser } from './fakeBrowser';
import { useWakeLock } from '../useWakeLock';

type Lock = { released: boolean; release: () => Promise<void> };
let browser: ReturnType<typeof fakeBrowser>;
let locks: Lock[];
const held = () => locks.filter((l) => !l.released).length;

beforeEach(() => {
  browser = fakeBrowser();
  locks = [];
  browser.navigator.wakeLock = {
    request: async () => {
      const lock: Lock = { released: false, release: async () => void (lock.released = true) };
      locks.push(lock);
      return lock;
    },
  };
});
afterEach(() => browser.restore());

const mountLock = (active: boolean) => renderHook(({ on }: { on: boolean }) => useWakeLock(on), { initialProps: { on: active } });

test('holds one lock while active and lets go when it stops', async () => {
  const hook = await mountLock(false);
  expect(held()).toBe(0);
  await hook.rerender({ on: true });
  expect(held()).toBe(1);
  await hook.rerender({ on: false });
  expect(held()).toBe(0);
});

test('lets go on unmount', async () => {
  const hook = await mountLock(true);
  await hook.unmount();
  expect(held()).toBe(0);
});

test('takes the lock again after the browser dropped it while hidden', async () => {
  await mountLock(true);
  locks[0].released = true;
  await act(async () => browser.show('hidden'));
  expect(held()).toBe(0);
  await act(async () => browser.show('visible'));
  expect(held()).toBe(1);
  await act(async () => browser.show('visible'));
  expect(locks).toHaveLength(2); // still held, so not asked for again
});

test('a lock granted after it is no longer needed is released', async () => {
  let grant!: () => void;
  const late: Lock = { released: false, release: async () => void (late.released = true) };
  browser.navigator.wakeLock = { request: () => new Promise((resolve) => (grant = () => resolve(late))) };
  const hook = await mountLock(true);
  await hook.unmount();
  await act(async () => grant());
  expect(late.released).toBe(true);
});

test('does nothing where the browser refuses or has no wake lock', async () => {
  browser.navigator.wakeLock = { request: async () => Promise.reject(new Error('low battery')) };
  await (await mountLock(true)).unmount();
  delete browser.navigator.wakeLock;
  await expect(mountLock(true)).resolves.toBeTruthy();
});
