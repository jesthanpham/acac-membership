import { withTimeout } from '../timeout';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('passes the value through when the promise settles in time', async () => {
  await expect(withTimeout(Promise.resolve(7), 1000, () => new Error('late'))).resolves.toBe(7);
  expect(jest.getTimerCount()).toBe(0);
});

test('passes a rejection through', async () => {
  await expect(withTimeout(Promise.reject(new Error('boom')), 1000, () => new Error('late'))).rejects.toThrow('boom');
});

test('rejects with the given error after ms', async () => {
  const p = withTimeout(new Promise(() => {}), 1000, () => new Error('late'));
  const check = expect(p).rejects.toThrow('late');
  await jest.advanceTimersByTimeAsync(1000);
  await check;
});
