import { fakeBrowser } from '@/pwa/__tests__/fakeBrowser';
import { reportFailure } from '../reportFailure';
import { startReporting } from '../startReporting';

jest.mock('../reportFailure', () => ({ reportFailure: jest.fn(), sendWaiting: jest.fn(async () => undefined), setSender: jest.fn() }));

test('uncaught errors are reported when they come from the app, and only then', () => {
  const browser = fakeBrowser();
  const handlers: Record<string, (e: object) => void> = {};
  const listen = jest.spyOn(window, 'addEventListener').mockImplementation(((type: string, fn: (e: object) => void) => void (handlers[type] = fn)) as never);
  startReporting(async () => undefined);
  startReporting(async () => undefined);
  expect(listen).toHaveBeenCalledTimes(3);

  const from = (url: string) => Object.assign(new Error('boom'), { stack: `Error: boom\n    at f (${url}:1:2)` });
  handlers.error({ error: from('chrome-extension://abc/x.js') });
  handlers.error({ error: null }); // "Script error." and the ResizeObserver notice carry no error
  handlers.unhandledrejection({ reason: new Error('Loading module /_expo/a.js failed.') });
  expect(reportFailure).not.toHaveBeenCalled();

  const ours = from('https://acacapp-47347.web.app/_expo/static/js/web/entry-1a.js');
  const refused = Object.assign(new Error(), { code: 'permission-denied' });
  handlers.error({ error: ours });
  handlers.unhandledrejection({ reason: refused });
  expect(jest.mocked(reportFailure).mock.calls).toEqual([['uncaught', ours], ['uncaught', refused]]);
  listen.mockRestore();
  browser.restore();
});
