import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text as MockText } from 'react-native';
import { signOutNow, useSession } from '@/auth/useSession';
import { installFakeStorage } from '@/card/__tests__/fakeStorage';
import RootLayout from '../../app/_layout';

// The session itself is tested in src/auth/__tests__/useSession.test.ts; here it is driven directly.
jest.mock('@/auth/useSession', () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useSession: jest.fn(),
  signOutNow: jest.fn(),
}));
jest.mock('@/data/memberships', () => ({
  claimImport: jest.fn(async () => ({ claimed: false })),
  fetchServerTime: jest.fn(async () => Date.now()),
}));
jest.mock('@/firebase', () => ({ auth: {}, db: {} }));
jest.mock('expo-router/js-tabs', () => {
  const Screen = ({ name }: { name: string }) => <MockText>{`screen:${name}`}</MockText>;
  const Protected = ({ guard, children }: { guard: boolean; children: React.ReactNode }) => (guard ? <>{children}</> : null);
  const Tabs = ({ children }: { children: React.ReactNode }) => <>{children}</>;
  Tabs.Screen = Screen;
  Tabs.Protected = Protected;
  return { Tabs };
});

const mockSession = (status: string, role: string | null = null) =>
  (useSession as jest.Mock).mockReturnValue({
    status,
    uid: status === 'signed-out' ? null : 'u1',
    user: role ? { role, name: 'A' } : null,
  });

beforeEach(() => {
  installFakeStorage();
  jest.clearAllMocks();
});

const snapshotFor = (uid: string, exec = false) =>
  localStorage.setItem(
    'acac.card.v1',
    JSON.stringify({ name: 'Ann', status: 'active', year: '2026-27', photoPath: null, photoDataUrl: null, qrValue: `acac:m:${uid}`, offsetMs: 0, savedAt: 1, exec }),
  );

// Hidden ones too: under the loading or error cover the screens stay mounted but are closed to keyboard and screen reader.
const screens = () => screen.queryAllByText(/^screen:/, { includeHiddenElements: true }).map((n) => n.props.children);

test('signed out sees only (auth)', async () => {
  mockSession('signed-out');
  await render(<RootLayout />);
  expect(screens()).toEqual(['screen:(auth)']);
});

test('member does not get (exec)', async () => {
  mockSession('signed-in', 'member');
  await render(<RootLayout />);
  expect(screens()).toEqual(['screen:(member)']);
});

test('exec gets member and exec screens', async () => {
  mockSession('signed-in', 'exec');
  await render(<RootLayout />);
  expect(screens()).toEqual(['screen:(member)', 'screen:(exec)']);
});

test('owner gets the same screens as an exec', async () => {
  mockSession('signed-in', 'owner');
  await render(<RootLayout />);
  expect(screens()).toEqual(['screen:(member)', 'screen:(exec)']);
});

test('needs-profile routes to Finish setting up and nothing else', async () => {
  mockSession('needs-profile');
  await render(<RootLayout />);
  expect(screens()).toEqual(['screen:(setup)']);
});

test('error state shows retry message and Sign out, keeps nothing authed', async () => {
  mockSession('error');
  await render(<RootLayout />);
  expect(screens()).toEqual([]);
  expect(screen.getByText("Can't reach the server. Retrying…")).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
});

test('an error later on keeps the screens under the message, so nothing typed is lost', async () => {
  mockSession('signed-in', 'exec');
  const r = await render(<RootLayout />);
  mockSession('error');
  await r.rerender(<RootLayout />);
  expect(screens()).toEqual(['screen:(member)', 'screen:(exec)']);
  expect(screen.getByText("Can't reach the server. Retrying…")).toBeTruthy();
});

test('an error before the profile was ever read opens no screens', async () => {
  mockSession('loading');
  const r = await render(<RootLayout />);
  mockSession('error');
  await r.rerender(<RootLayout />);
  expect(screens()).toEqual([]);
});

test('loading after sign-out keeps (auth) mounted and shows a spinner (sign-up survives createAccount)', async () => {
  mockSession('signed-out');
  const r = await render(<RootLayout />);
  mockSession('loading');
  await r.rerender(<RootLayout />);
  expect(screens()).toEqual(['screen:(auth)']);
  expect(screen.getByLabelText('Loading')).toBeTruthy();
});

test('a cold start mounts no screens until the session is known, so a reloaded URL is not redirected', async () => {
  mockSession('loading');
  const r = await render(<RootLayout />);
  expect(screens()).toEqual([]);
  expect(screen.getByLabelText('Loading')).toBeTruthy();
  mockSession('signed-in', 'exec');
  await r.rerender(<RootLayout />);
  expect(screens()).toEqual(['screen:(member)', 'screen:(exec)']);
});

test('the layout no longer calls claimImport itself (the card does, when not active)', async () => {
  const { claimImport } = jest.requireMock('@/data/memberships');
  claimImport.mockClear();
  mockSession('signed-in', 'member');
  await render(<RootLayout />);
  expect(claimImport).not.toHaveBeenCalled();
});

test('loading with a saved card for this user mounts the card with no spinner (cold start offline)', async () => {
  snapshotFor('u1');
  mockSession('loading');
  await render(<RootLayout />);
  expect(screens()).toEqual(['screen:(member)']);
  expect(screen.queryByLabelText('Loading')).toBeNull();
});

test("loading with this exec's saved card mounts the exec pages too, so a reloaded exec page stays put", async () => {
  snapshotFor('u1', true);
  mockSession('loading');
  await render(<RootLayout />);
  expect(screens()).toEqual(['screen:(member)', 'screen:(exec)']);
});

test("loading with another user's saved card keeps the spinner and no card", async () => {
  snapshotFor('someone-else');
  mockSession('loading');
  await render(<RootLayout />);
  expect(screens()).not.toContain('screen:(member)');
  expect(screen.getByLabelText('Loading')).toBeTruthy();
});

test('the loading spinner offers Sign out after 5 s', async () => {
  jest.useFakeTimers();
  try {
    mockSession('loading');
    await render(<RootLayout />);
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    expect(signOutNow).toHaveBeenCalled();
  } finally {
    jest.useRealTimers();
  }
});

test('screens under the cover are kept but cannot be reached by keyboard or screen reader', async () => {
  mockSession('signed-in', 'exec');
  const r = await render(<RootLayout />);
  expect(screen.queryAllByText(/^screen:/)).toHaveLength(2);
  mockSession('error');
  await r.rerender(<RootLayout />);
  expect(screen.queryAllByText(/^screen:/)).toHaveLength(0);
  expect(screens()).toHaveLength(2);
});
