import { gateFor } from '../gate';

const signedIn = (role: string) => ({ status: 'signed-in', uid: 'u1', user: { role } }) as unknown as Parameters<typeof gateFor>[0];

test.each([
  ['member', false, false],
  ['exec', true, false],
  ['owner', true, true],
])('a signed-in %s: exec pages %s, owner pages %s', (role, exec, owner) => {
  expect(gateFor(signedIn(role), false)).toMatchObject({ auth: false, member: true, exec, owner });
});

test('nobody signed out gets past sign-in', () => {
  expect(gateFor({ status: 'signed-out', uid: null, user: null }, false)).toMatchObject({ auth: true, member: false, exec: false, setup: false });
});
