import * as fns from '../../functions/src/index';

type Endpoint = { platform?: string; maxInstances?: unknown; concurrency?: unknown; cpu?: unknown; region?: string[] };
const endpoints = Object.entries(fns).map(([name, fn]) => [name, (fn as unknown as { __endpoint: Endpoint }).__endpoint] as const);

test('both functions are covered', () => {
  expect(endpoints.map(([name]) => name).sort()).toEqual(['claimImportedMembership', 'getServerTime']);
});

// The budget alert does not stop spending, so every function needs its own ceiling.
test.each(endpoints)('%s is capped at 3 instances, with the default 80 calls per instance', (_name, e) => {
  expect(e.platform).toBe('gcfv2');
  expect(e.region).toEqual(['northamerica-northeast2']);
  expect(e.maxInstances).toBe(3);
  // Setting either of these would change how many calls 3 instances can take: resize MAX_INSTANCES with it.
  expect(typeof e.concurrency).not.toBe('number');
  expect(typeof e.cpu).not.toBe('number');
});
