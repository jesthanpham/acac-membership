import type { FailureReport } from '../describeFailure';

type Module = typeof import('../reportFailure');
let mod: Module;
let saved: Record<string, string>;
let browser: Record<string, unknown>;
const real = { window: Object.getOwnPropertyDescriptor(globalThis, 'window'), navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator'), localStorage: Object.getOwnPropertyDescriptor(globalThis, 'localStorage') };
const refused = () => Object.assign(new Error('no'), { code: 'permission-denied' });
const tick = () => new Promise((r) => setImmediate(r));
const waiting = () => JSON.parse(saved[mod.OUTBOX_KEY] ?? '[]') as FailureReport[];

/** A fresh page load. Storage stays. */
const load = () => jest.isolateModules(() => void (mod = require('../reportFailure')));

beforeEach(() => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  saved = {};
  browser = { onLine: true };
  const define = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  define('window', { location: { pathname: '/events' } });
  define('navigator', browser);
  define('localStorage', {
    getItem: (k: string) => saved[k] ?? null,
    setItem: (k: string, v: string) => void (saved[k] = v),
    removeItem: (k: string) => void delete saved[k],
  });
  load();
});
afterEach(() => {
  jest.restoreAllMocks();
  for (const [name, d] of Object.entries(real)) {
    if (d) Object.defineProperty(globalThis, name, d);
    else delete (globalThis as Record<string, unknown>)[name];
  }
});

test('a failure is sent, and then forgotten', async () => {
  const send = jest.fn(async () => undefined);
  mod.setSender(send);
  mod.reportFailure('eventSave', refused());
  await tick();
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ where: 'eventSave', kind: 'permission-denied', screen: '/events' }));
  expect(waiting()).toEqual([]);
});

test('one that could not be sent is kept through a reload and sent then', async () => {
  mod.setSender(async () => Promise.reject(new Error('offline')));
  mod.reportFailure('eventSave', refused());
  mod.reportFailure('signIn', refused());
  await tick();
  expect(waiting().map((r) => r.where)).toEqual(['eventSave', 'signIn']);

  load();
  const sent: string[] = [];
  mod.setSender(async (r) => void sent.push(r.where));
  await mod.sendWaiting();
  expect(sent).toEqual(['eventSave', 'signIn']);
  expect(waiting()).toEqual([]);
});

test('the same failure again is not sent, until a while later', async () => {
  const send = jest.fn(async () => undefined);
  mod.setSender(send);
  const now = jest.spyOn(Date, 'now');
  mod.reportFailure('doorCheckIn', refused());
  mod.reportFailure('doorCheckIn', refused());
  await tick();
  expect(send).toHaveBeenCalledTimes(1);
  now.mockRestore();
  jest.useFakeTimers({ now: Date.now() + mod.REPEAT_MS + 1000, doNotFake: ['setImmediate'] });
  mod.reportFailure('doorCheckIn', refused());
  jest.useRealTimers();
  await tick();
  expect(send).toHaveBeenCalledTimes(2);
});

test('a loop of different failures stops being reported', async () => {
  const send = jest.fn(async () => undefined);
  mod.setSender(send);
  for (let i = 0; i < 50; i++) {
    mod.reportFailure(`place${'x'.repeat(i)}`, refused());
    await tick();
  }
  expect(send).toHaveBeenCalledTimes(mod.MAX_PER_LOAD);
});

test('nothing is reported while the phone is offline, or for a wrong password', () => {
  mod.reportFailure('signIn', Object.assign(new Error(), { code: 'auth/invalid-credential' }));
  browser.onLine = false;
  mod.reportFailure('signIn', refused());
  expect(waiting()).toEqual([]);
});

test('storage that does not work never breaks the caller or repeats a report for ever', async () => {
  saved[mod.OUTBOX_KEY] = JSON.stringify([{ where: 'old' }]);
  Object.assign(localStorage, {
    removeItem: () => {
      throw new Error('blocked');
    },
  });
  const send = jest.fn(async () => undefined);
  mod.setSender(send);
  expect(() => mod.reportFailure('signIn', refused())).not.toThrow();
  await tick();
  await tick();
  expect(send.mock.calls.length).toBeLessThanOrEqual(10);
});
