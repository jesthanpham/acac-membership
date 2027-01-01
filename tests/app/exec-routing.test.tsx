// The repo's __mocks__/expo-router stubs the router for screen tests; this one needs the real one.
jest.unmock('expo-router');
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { Text } from 'react-native';
import { installFakeStorage } from '@/card/__tests__/fakeStorage';
import * as RootLayout from '../../app/_layout';
import * as execLayout from '../../app/(exec)/_layout';
import * as More from '../../app/(exec)/more';

let mockRole = 'owner';
jest.mock('@/auth/useSession', () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useSession: () => ({ status: 'signed-in', uid: 'u1', user: { role: mockRole, name: 'E' } }),
  signOutNow: jest.fn(),
}));
jest.mock('@/firebase', () => ({ auth: {}, db: {} }));

const page = (label: string) => {
  const P = () => <Text>{`page:${label}`}</Text>;
  return P;
};

const routes = () => ({
  _layout: RootLayout,
  '(member)/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
  '(member)/index': page('card'),
  '(member)/partners': page('partners'),
  '(exec)/_layout': execLayout, // the module, so unstable_settings is read too
  '(exec)/events/[id]': page('event'),
  '(exec)/events/[id]/scan': page('door'),
  '(exec)/events/index': page('events'),
  '(exec)/import': page('import'),
  '(exec)/manage-partners': page('manage-partners'),
  '(exec)/members/[uid]': page('member'),
  '(exec)/members/index': page('members'),
  '(exec)/more': More,
  '(exec)/scan-member': page('scan-member'),
});

const start = async (url: string) => (await renderRouter(routes(), { initialUrl: url })) as unknown as { getPathname(): string };
const pressTab = (name: string) => act(async () => fireEvent.press(screen.getByRole('tab', { name })));
const selectedTabs = () => screen.getAllByRole('tab', { selected: true }).map((t) => t.props['aria-label'] ?? t.props.accessibilityLabel);

beforeEach(() => {
  installFakeStorage();
  mockRole = 'owner';
});

test('an exec has no More tab: everything on it is for owners', async () => {
  mockRole = 'exec';
  await start('/');
  expect(screen.getAllByRole('tab').map((t) => t.props['aria-label'] ?? t.props.accessibilityLabel)).toEqual(['Card', 'Members', 'Events']);
});

test('every tab opens its own page and is the only one marked selected', async () => {
  await start('/');
  expect(screen.getAllByRole('tab')).toHaveLength(4);
  expect(screen.getByText('page:card')).toBeTruthy();
  expect(selectedTabs()).toEqual(['Card']);
  await pressTab('Members');
  expect(screen.getByText('page:members')).toBeTruthy();
  expect(selectedTabs()).toEqual(['Members']);
  await pressTab('Events');
  expect(screen.getByText('page:events')).toBeTruthy();
  expect(selectedTabs()).toEqual(['Events']);
  await pressTab('More');
  expect(screen.getByRole('header', { name: 'More' })).toBeTruthy();
  expect(selectedTabs()).toEqual(['More']);
  await pressTab('Card');
  expect(screen.getByText('page:card')).toBeTruthy();
  expect(selectedTabs()).toEqual(['Card']);
});

test.each([
  ['Manage partners', '/manage-partners'],
  ['Import list', '/import'],
])('More links to %s', async (label, path) => {
  const r = await start('/more');
  await act(async () => fireEvent.press(screen.getByRole('button', { name: label })));
  expect(r.getPathname()).toBe(path);
});

test.each([
  ['/events/e1/scan', 'Events', '/events'],
  ['/members/u9', 'Members', '/members'],
  ['/scan-member', 'Members', '/members'],
  ['/import', 'More', '/more'],
  ['/partners', 'Card', '/'],
])('on %s the %s tab is selected and goes back to its first page', async (url, tab, home) => {
  const r = await start(url);
  expect(selectedTabs()).toEqual([tab]);
  await pressTab(tab);
  expect(r.getPathname()).toBe(home);
});

test('switching tabs many times does not pile up pages', async () => {
  await start('/');
  for (let i = 0; i < 4; i++) {
    await pressTab('Members');
    await pressTab('Card');
    await pressTab('Events');
    await pressTab('More');
    await pressTab('Card');
  }
  expect(screen.queryAllByText('page:events', { includeHiddenElements: true }).length).toBeLessThanOrEqual(1);
  expect(screen.queryAllByText('page:members', { includeHiddenElements: true }).length).toBeLessThanOrEqual(1);
});
