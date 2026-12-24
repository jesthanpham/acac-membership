/**
 * Cold start with no signal, using the REAL session (no useSession mock): Firebase Auth reports the
 * user only after the first render and the profile doc is missing from the local cache. A card saved
 * on this device for this same uid must show at once.
 */
import { act, render, screen } from '@testing-library/react-native';
import { SessionProvider } from '@/auth/useSession';
import { installFakeStorage } from '@/card/__tests__/fakeStorage';
import { membershipYear } from '@/domain/membershipYear';
import { NO_ANSWER_MS } from '@/member/useCardData';
import MemberHome from '../../../app/(member)/index';
import RootLayout from '../../../app/_layout';

let mockAuthCbs: ((u: { uid: string } | null) => void)[] = [];
jest.mock('@/firebase', () => ({ auth: { currentUser: { uid: 'u1', emailVerified: true } }, db: {} }));
jest.mock('firebase/auth', () => ({
  // Like the real SDK: the restored user arrives asynchronously, never during the first render.
  onAuthStateChanged: jest.fn((_a: unknown, cb: (u: { uid: string } | null) => void) => {
    mockAuthCbs.push(cb);
    Promise.resolve().then(() => cb({ uid: 'u1' }));
    return () => {};
  }),
  signOut: jest.fn(async () => {}),
  sendEmailVerification: jest.fn(),
}));
jest.mock('firebase/firestore', () => ({
  doc: jest.fn(() => ({})),
  // Offline: users/{uid} is not in the local cache and the server can't be reached.
  onSnapshot: jest.fn((_r: unknown, _o: unknown, next: (s: unknown) => void) => {
    next({ exists: () => false, data: () => undefined, metadata: { fromCache: true } });
    return () => {};
  }),
}));
jest.mock('@/data/memberships', () => ({
  fetchServerTime: jest.fn(async () => {
    throw new Error('offline');
  }),
  claimImport: jest.fn(),
  useMyMemberships: () => ({ memberships: null, fromCache: true, status: 'loading' }),
}));
jest.mock('@/data/photos', () => ({ photoDataUrl: jest.fn() }));
jest.mock('react-native-qrcode-svg', () => ({ __esModule: true, default: () => null }));
// The real navigator needs a router; this one mounts the real card screen when the gate lets it.
jest.mock('expo-router/js-tabs', () => {
  const Screen = ({ name }: { name: string }) => {
    if (name !== '(member)') return null;
    const MemberHome = require('../../../app/(member)/index').default;
    return <MemberHome />;
  };
  const Protected = ({ guard, children }: { guard: boolean; children: React.ReactNode }) => (guard ? <>{children}</> : null);
  const Tabs = ({ children }: { children: React.ReactNode }) => <>{children}</>;
  Tabs.Screen = Screen;
  Tabs.Protected = Protected;
  return { Tabs };
});

const saveCardFor = (uid: string) =>
  localStorage.setItem(
    'acac.card.v1',
    JSON.stringify({
      name: 'Ann',
      status: 'active',
      year: membershipYear(new Date()),
      photoPath: 'photos/u1/1.jpg',
      photoDataUrl: null,
      qrValue: `acac:m:${uid}`,
      offsetMs: 0,
      savedAt: Date.now(),
    }),
  );

/** Let the async auth callback land, then let time pass without an answer. */
const settle = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  await act(async () => jest.advanceTimersByTime(NO_ANSWER_MS));
};

beforeEach(() => {
  jest.useFakeTimers();
  installFakeStorage();
  mockAuthCbs = [];
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('the app, cold start offline', () => {
  test('a card saved for this uid shows (name, Active), not "Can\'t load your card"', async () => {
    saveCardFor('u1');
    await render(<RootLayout />);
    await settle();
    expect(screen.getByText('Ann')).toBeTruthy();
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.queryByText("Can't load your card.")).toBeNull();
    expect(screen.queryByLabelText('Loading your card')).toBeNull();
  });

  test('one sign-in subscription feeds every screen', async () => {
    saveCardFor('u1');
    await render(<RootLayout />);
    await settle();
    expect(mockAuthCbs).toHaveLength(1);
  });

  test('a card saved for a different uid is not shown', async () => {
    saveCardFor('someone-else');
    await render(<RootLayout />);
    await settle();
    expect(screen.queryByText('Ann')).toBeNull();
    expect(screen.queryByText('Active')).toBeNull();
  });
});

// The card screen on its own, mounted before the session knows the uid: it must pick the saved card up
// once the uid arrives, not lock in "no snapshot" from its first render.
describe('the card screen, uid known only after its first render', () => {
  const mount = () =>
    render(
      <SessionProvider>
        <MemberHome />
      </SessionProvider>,
    );

  test('shows the card saved for this uid once the uid arrives', async () => {
    saveCardFor('u1');
    await mount();
    await settle();
    expect(screen.getByText('Ann')).toBeTruthy();
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.queryByText("Can't load your card.")).toBeNull();
  });

  test('never shows a card saved for a different uid', async () => {
    saveCardFor('someone-else');
    await mount();
    await settle();
    expect(screen.queryByText('Ann')).toBeNull();
    expect(screen.getByText("Can't load your card.")).toBeTruthy();
  });

  test('an Active card saved in a past membership year shows as not active', async () => {
    localStorage.setItem(
      'acac.card.v1',
      JSON.stringify({ name: 'Ann', status: 'active', year: '2020-21', photoPath: null, photoDataUrl: null, qrValue: 'acac:m:u1', offsetMs: 0, savedAt: Date.now() }),
    );
    await mount();
    await settle();
    expect(screen.getByText('Ann')).toBeTruthy();
    expect(screen.getByText('Expired')).toBeTruthy();
    expect(screen.queryByText('Active')).toBeNull();
  });
});

test('useSession outside <SessionProvider> fails loudly', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await expect(render(<MemberHome />)).rejects.toThrow('useSession must be used inside <SessionProvider>');
});
