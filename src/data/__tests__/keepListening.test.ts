import { keepListening, LISTEN_RETRY_MAX_MS } from '../keepListening';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const setup = () => {
  const calls: { ok: () => void; fail: () => void }[] = [];
  const stop = keepListening((ok, fail) => {
    calls.push({ ok, fail });
    return () => {};
  });
  return { calls, stop, latest: () => calls[calls.length - 1] };
};

test('waits twice as long after each failure in a row, and starts over once it works', () => {
  const { calls, latest } = setup();
  latest().fail();
  jest.advanceTimersByTime(999);
  expect(calls).toHaveLength(1);
  jest.advanceTimersByTime(1);
  expect(calls).toHaveLength(2);
  latest().fail();
  jest.advanceTimersByTime(1000);
  expect(calls).toHaveLength(2);
  jest.advanceTimersByTime(1000);
  expect(calls).toHaveLength(3);
  latest().ok();
  latest().fail();
  jest.advanceTimersByTime(1000);
  expect(calls).toHaveLength(4);
});

test('never waits longer than the maximum', () => {
  const { calls, latest } = setup();
  for (let i = 0; i < 12; i++) {
    latest().fail();
    jest.advanceTimersByTime(LISTEN_RETRY_MAX_MS);
  }
  expect(calls).toHaveLength(13);
});

test('does not start again after being stopped', () => {
  const { calls, stop, latest } = setup();
  latest().fail();
  stop();
  latest().fail();
  jest.advanceTimersByTime(LISTEN_RETRY_MAX_MS);
  expect(calls).toHaveLength(1);
});
