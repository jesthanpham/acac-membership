// Reloading a page must not lose the URL while the session is still loading. Uses the real router and root layout.
jest.unmock('expo-router');
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { Text } from 'react-native';
import { installFakeStorage } from '@/card/__tests__/fakeStorage';
import * as RootLayout from '../../app/_layout';
import * as NotFound from '../../app/+not-found';
import * as authLayout from '../../app/(auth)/_layout';
import * as Join from '../../app/(auth)/join';
import * as Welcome from '../../app/(auth)/welcome';
import * as execLayout from '../../app/(exec)/_layout';

type S = { status: string; uid: string | null; user: object | null };

// The session is driven from the test through a tiny store, so the layout re-renders as it would for real.
jest.mock('@/auth/useSession', () => {
  const { useSyncExternalStore } = jest.requireActual('react');
  let current: S = { status: 'loading', uid: null, user: null };
  const listeners = new Set<() => void>();
  return {
    SessionProvider: ({ children }: { children: React.ReactNode }) => children,
    useSession: () =>
      useSyncExternalStore(
        (l: () => void) => (listeners.add(l), () => listeners.delete(l)),
        () => current,
      ),
    signOutNow: jest.fn(),
    __set: (s: S) => {
      current = s;
      listeners.forEach((l) => l());
    },
  };
});
jest.mock('@/firebase', () => ({ auth: {}, db: {} }));
jest.mock('@/pwa/registerServiceWorker', () => ({ registerServiceWorker: () => undefined }));

const setSession = (s: S) => act(async () => jest.requireMock('@/auth/useSession').__set(s));

const page = (label: string) => {
  const P = () => <Text>{`page:${label}`}</Text>;
  return P;
};

const routes = () => ({
  _layout: RootLayout,
  '+not-found': NotFound,
  '(auth)/_layout': authLayout,
  '(auth)/join': Join,
  '(auth)/sign-in': page('sign-in'),
  '(auth)/sign-up': page('sign-up'),
  '(auth)/welcome': Welcome,
  '(setup)/finish-setup': page('setup'),
  '(member)/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
  '(member)/index': page('card'),
  '(member)/partners': page('partners'),
  '(exec)/_layout': execLayout,
  '(exec)/events/[id]/scan': page('door'),
  '(exec)/members/index': page('members'),
});

const LOADING: S = { status: 'loading', uid: null, user: null };
const exec: S = { status: 'signed-in', uid: 'u1', user: { role: 'exec', name: 'E' } };
const member: S = { status: 'signed-in', uid: 'u2', user: { role: 'member', name: 'M' } };
const signedOut: S = { status: 'signed-out', uid: null, user: null };

beforeEach(() => installFakeStorage());

/** A cold start on `url`: auth restores, then the profile arrives as `then`. */
async function reloadOn(url: string, then: S) {
  await setSession(LOADING);
  await renderRouter(routes(), { initialUrl: url });
  if (then.uid) await setSession({ ...LOADING, uid: then.uid }); // auth restored, profile not read yet
  await setSession(then);
}

test('an exec reloading the door scanner stays on the door scanner', async () => {
  await reloadOn('/events/e1/scan', exec);
  expect(screen.getByText('page:door')).toBeTruthy();
});

test('an exec with a saved card on this device reloading the door scanner stays on it', async () => {
  localStorage.setItem(
    'acac.card.v1',
    JSON.stringify({ name: 'E', status: 'active', year: '2026-27', qrValue: 'acac:m:u1', offsetMs: 0, savedAt: 1, exec: true }),
  );
  await reloadOn('/events/e1/scan', exec);
  expect(screen.getByText('page:door')).toBeTruthy();
});

test('a member reloading the partner list stays on the partner list', async () => {
  await reloadOn('/partners', member);
  expect(screen.getByText('page:partners')).toBeTruthy();
});

test('a member who opens an exec link lands on their card', async () => {
  await reloadOn('/events/e1/scan', member);
  expect(screen.getByText('page:card')).toBeTruthy();
  expect(screen.queryByText('page:door')).toBeNull();
});

test('an owner reloading the door scanner stays on the door scanner', async () => {
  await reloadOn('/events/e1/scan', { ...exec, user: { role: 'owner', name: 'O' } });
  expect(screen.getByText('page:door')).toBeTruthy();
});

test.each(['/', '/events/e1/scan'])('a signed-out visitor on %s can choose to join or sign in', async (url) => {
  await reloadOn(url, signedOut);
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Join ACAC' })));
  expect(screen.getByText('page:sign-up')).toBeTruthy();
});

test('the /join link opens sign-up', async () => {
  await reloadOn('/join', signedOut);
  expect(screen.getByText('page:sign-up')).toBeTruthy();
});

test('the /join link takes someone already signed in to their card', async () => {
  await reloadOn('/join', member);
  expect(screen.getByText('page:card')).toBeTruthy();
});

test('an unknown address says so and leads back to the card', async () => {
  await reloadOn('/nope', member);
  expect(screen.getByText('Page not found')).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Go to my card' })));
  expect(screen.getByText('page:card')).toBeTruthy();
});

test('members have no tab bar', async () => {
  await reloadOn('/', member);
  expect(screen.queryAllByRole('tab')).toEqual([]);
});
