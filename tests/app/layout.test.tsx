import { render, screen } from '@testing-library/react-native';
import { Text as MockText } from 'react-native';
import { useSession } from '@/auth/useSession';
import RootLayout from '../../app/_layout';

jest.mock('@/auth/useSession');
jest.mock('@/data/memberships', () => ({ claimImport: jest.fn(async () => ({ claimed: false })) }));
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

const screens = () => screen.queryAllByText(/^screen:/).map((n) => n.props.children);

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

test('loading keeps (auth) mounted and shows a spinner', async () => {
  mockSession('loading');
  await render(<RootLayout />);
  expect(screens()).toEqual(['screen:(auth)']);
  expect(screen.getByLabelText('Loading')).toBeTruthy();
});

test('the layout no longer calls claimImport itself (the card does, when not active)', async () => {
  const { claimImport } = jest.requireMock('@/data/memberships');
  claimImport.mockClear();
  mockSession('signed-in', 'member');
  await render(<RootLayout />);
  expect(claimImport).not.toHaveBeenCalled();
});
