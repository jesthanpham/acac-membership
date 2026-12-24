import { act, renderHook } from '@testing-library/react-native';
import { whileSigningUp } from '@/auth/signingUp';
import { fakeBrowser } from './fakeBrowser';
import { SETTLE_MS, useAutoUpdate } from '../useAutoUpdate';

let mockPath = '/';
let mockReady = true;
let mockApplied = 0;
jest.mock('expo-router', () => ({ usePathname: () => mockPath }));
jest.mock('../updates', () => ({ useUpdateReady: () => mockReady, applyUpdate: () => void mockApplied++ }));

let browser: ReturnType<typeof fakeBrowser>;
beforeEach(() => {
  jest.useFakeTimers();
  browser = fakeBrowser();
  mockReady = true;
  mockApplied = 0;
});
afterEach(() => {
  browser.restore();
  jest.useRealTimers();
});

async function open(path: string, exec = false) {
  mockPath = path;
  const hook = await renderHook(() => useAutoUpdate(!exec));
  return {
    bar: () => hook.result.current,
    go: async (to: string) => {
      mockPath = to;
      await hook.rerender({});
      await act(async () => jest.advanceTimersByTime(SETTLE_MS));
    },
  };
}

test('waits on the open page and shows the bar', async () => {
  const p = await open('/');
  await act(async () => jest.advanceTimersByTime(60_000));
  expect(p.bar()).toBe(true);
  expect(mockApplied).toBe(0);
});

test('applies when moving between two quiet screens', async () => {
  const p = await open('/');
  await p.go('/partners');
  expect(mockApplied).toBe(1);
});

test('applies when a quiet screen is hidden', async () => {
  await open('/');
  await act(async () => browser.show('hidden'));
  expect(mockApplied).toBe(1);
});

test('never applies by itself on the door scanner, and shows no bar there', async () => {
  const p = await open('/events/e1/scan');
  await act(async () => browser.show('hidden'));
  await act(async () => browser.show('visible'));
  await p.go('/events/e1');
  await p.go('/events/e1/scan');
  expect(mockApplied).toBe(0);
  expect(p.bar()).toBe(false);
});

// The camera and file pickers hide the page, so a reload there would throw the form away.
test.each(['/sign-up', '/finish-setup', '/photo', '/import', '/members', '/members/u1', '/events'])('hiding or leaving %s does not reload it', async (path) => {
  const p = await open(path);
  await act(async () => browser.show('hidden'));
  await act(async () => browser.show('visible'));
  await p.go('/');
  expect(mockApplied).toBe(0);
  expect(p.bar()).toBe(true);
});

test('does not interrupt an account being created', async () => {
  await open('/');
  await act(() => whileSigningUp(async () => browser.show('hidden')));
  expect(mockApplied).toBe(0);
});

test('does nothing without an update', async () => {
  mockReady = false;
  const p = await open('/');
  await act(async () => browser.show('hidden'));
  await p.go('/partners');
  expect(p.bar()).toBe(false);
  expect(mockApplied).toBe(0);
});

test('never reloads by itself for an exec: their other tabs can hold a pasted list or a half-filled form', async () => {
  const p = await open('/', true);
  await p.go('/more');
  await act(async () => browser.show('hidden'));
  expect(mockApplied).toBe(0);
  expect(p.bar()).toBe(true);
});
