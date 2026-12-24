import { FakeRegistration, FakeWorker, fakeBrowser } from './fakeBrowser';

type Updates = typeof import('../updates');
let browser: ReturnType<typeof fakeBrowser>;
let updates: Updates;
let reg: FakeRegistration;

const watch = () => updates.watchForUpdates(reg as unknown as ServiceWorkerRegistration);
function finishInstall() {
  const worker = new FakeWorker();
  reg.installing = worker;
  reg.emit('updatefound');
  reg.installing = null;
  reg.waiting = worker;
  worker.emit('statechange');
  return worker;
}

function setUp(options?: { controlled: boolean }) {
  browser = fakeBrowser(options);
  jest.isolateModules(() => {
    updates = require('../updates');
  });
  reg = new FakeRegistration();
}
beforeEach(() => {
  jest.useFakeTimers();
  setUp();
});
afterEach(() => {
  browser.restore();
  jest.useRealTimers();
});

test('a new version that finishes installing is offered, without reloading', () => {
  watch();
  expect(updates.isUpdateReady()).toBe(false);
  finishInstall();
  expect(updates.isUpdateReady()).toBe(true);
  expect(browser.reloads).toBe(0);
});

test('a version already waiting at launch is offered', () => {
  reg.waiting = new FakeWorker();
  watch();
  expect(updates.isUpdateReady()).toBe(true);
});

test('the very first install is not an update and never reloads', () => {
  browser.restore();
  setUp({ controlled: false });
  watch();
  finishInstall();
  browser.container.emit('controllerchange');
  expect(updates.isUpdateReady()).toBe(false);
  expect(browser.reloads).toBe(0);
});

test('applying tells the waiting worker to take over, then reloads once it has', () => {
  watch();
  const worker = finishInstall();
  updates.applyUpdate();
  updates.applyUpdate();
  expect(worker.messages).toEqual([{ type: 'SKIP_WAITING' }]);
  expect(browser.reloads).toBe(0);
  browser.container.emit('controllerchange');
  expect(browser.reloads).toBe(1);
});

test('applying still reloads if the new worker never takes over', () => {
  watch();
  finishInstall();
  updates.applyUpdate();
  jest.advanceTimersByTime(updates.TAKEOVER_MS);
  expect(browser.reloads).toBe(1);
});

test('an update accepted in another tab is offered here, not forced', () => {
  watch();
  browser.container.emit('controllerchange');
  expect(browser.reloads).toBe(0);
  expect(updates.isUpdateReady()).toBe(true);
  updates.applyUpdate();
  expect(browser.reloads).toBe(1);
});

test('coming back to the app checks for a new version, at most once a minute', () => {
  watch();
  browser.show('visible');
  expect(reg.checks).toBe(0);
  jest.advanceTimersByTime(updates.CHECK_EVERY_MS);
  browser.show('hidden');
  expect(reg.checks).toBe(0);
  browser.show('visible');
  browser.show('visible');
  expect(reg.checks).toBe(1);
});
