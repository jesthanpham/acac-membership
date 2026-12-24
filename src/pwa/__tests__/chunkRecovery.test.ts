import { fakeBrowser } from './fakeBrowser';

type Recovery = typeof import('../chunkRecovery');
let browser: ReturnType<typeof fakeBrowser>;
const load = (): Recovery => {
  let m!: Recovery;
  jest.isolateModules(() => {
    m = require('../chunkRecovery');
  });
  return m;
};
const missing = () => Object.assign(new Error('Loading module /_expo/static/js/web/scan-1.js failed.\n(error: x)'), { name: 'AsyncRequireError' });

beforeEach(() => {
  browser = fakeBrowser();
});
afterEach(() => browser.restore());

test('a missing screen file reloads the page once', () => {
  const r = load();
  expect(r.recoverFromChunkError(missing())).toBe(true);
  expect(r.recoverFromChunkError(missing())).toBe(true); // same page, already reloading
  expect(browser.reloads).toBe(1);
});

test('if it fails again right after the reload, it does not loop', () => {
  load().recoverFromChunkError(missing());
  expect(load().recoverFromChunkError(missing())).toBe(false);
  expect(browser.reloads).toBe(1);
});

test('a later deploy in the same tab can recover again', () => {
  const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
  const first = load();
  first.recoverFromChunkError(missing());
  now.mockReturnValue(1_000_000 + first.RETRY_AFTER_MS);
  expect(load().recoverFromChunkError(missing())).toBe(true);
  expect(browser.reloads).toBe(2);
});

test('other errors, being offline, and blocked storage do not reload', () => {
  const r = load();
  expect(r.recoverFromChunkError(new Error('Failed to fetch'))).toBe(false);
  expect(r.recoverFromChunkError(undefined)).toBe(false);
  browser.navigator.onLine = false;
  expect(r.recoverFromChunkError(missing())).toBe(false);
  browser.navigator.onLine = true;
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    get: () => {
      throw new Error('blocked');
    },
  });
  expect(r.recoverFromChunkError(missing())).toBe(false);
  expect(browser.reloads).toBe(0);
});

test('catches a failed load that no screen handled', () => {
  load().installChunkRecovery();
  browser.window.emit('unhandledrejection', { reason: new Error('something else') });
  expect(browser.reloads).toBe(0);
  browser.window.emit('unhandledrejection', { reason: missing() });
  expect(browser.reloads).toBe(1);
});
