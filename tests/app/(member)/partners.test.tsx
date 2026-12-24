import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking, Platform } from 'react-native';
import { usePartnersState } from '@/data/partners';
import Partners from '../../../app/(member)/partners';

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ canGoBack: () => false, replace: mockReplace }) }));
jest.mock('@/firebase', () => ({ db: {} }));
jest.mock('@/data/partners', () => ({
  ...jest.requireActual('@/data/partners'),
  usePartnersState: jest.fn(),
}));

const p = (id: string, o: object = {}) => ({
  id, name: id, discount: '10% off', category: 'Food', address: null, url: null, hidden: false, sortOrder: 0, ...o,
});
const set = (partners: object[], extra = {}) =>
  (usePartnersState as jest.Mock).mockReturnValue({ partners, loading: false, error: false, offline: false, ...extra });

beforeEach(() => jest.clearAllMocks());

test('members ask only for visible partners', async () => {
  set([]);
  await render(<Partners />);
  expect(usePartnersState).toHaveBeenCalledWith(false);
});

test('groups partners under category headings', async () => {
  set([p('Cafe'), p('Bookstore', { category: 'Books' })]);
  await render(<Partners />);
  expect(screen.getByRole('header', { name: 'Books' })).toBeTruthy();
  expect(screen.getByRole('header', { name: 'Food' })).toBeTruthy();
  expect(screen.getByText('Cafe')).toBeTruthy();
});

test('shows a link only when there is a url and an address only when present', async () => {
  set([p('Cafe', { url: 'https://cafe.ca', address: '1 Main St' }), p('Plain')]);
  await render(<Partners />);
  expect(screen.getByText('1 Main St')).toBeTruthy();
  expect(screen.getAllByText('Visit website')).toHaveLength(1);
  expect(screen.queryByText('null')).toBeNull();
  const spy = jest.spyOn(Linking, 'openURL').mockResolvedValue();
  await fireEvent.press(screen.getByText('Visit website'));
  expect(spy).toHaveBeenCalledWith('https://cafe.ca');
});

test('empty state', async () => {
  set([]);
  await render(<Partners />);
  expect(screen.getByText('No partners yet')).toBeTruthy();
});

test('on the web the link opens by itself in a new tab, so pressing it does not open a second one', async () => {
  const os = jest.replaceProperty(Platform, 'OS', 'web');
  try {
    set([p('Cafe', { url: 'https://cafe.ca' })]);
    await render(<Partners />);
    const link = screen.getByRole('link', { name: 'Visit website, Cafe' });
    expect(link.props).toMatchObject({ href: 'https://cafe.ca', hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } });
    const spy = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    spy.mockClear();
    await fireEvent.press(link);
    expect(spy).not.toHaveBeenCalled();
  } finally {
    os.restore();
  }
});

test('a failed load says so', async () => {
  set([], { error: true });
  await render(<Partners />);
  expect(screen.getByText("Couldn't load the partners")).toBeTruthy();
  expect(screen.queryByText('No partners yet')).toBeNull();
});

test('offline, with and without a list', async () => {
  set([], { offline: true });
  const view = await render(<Partners />);
  expect(screen.getByText('No connection')).toBeTruthy();
  expect(screen.queryByText('No partners yet')).toBeNull();
  set([p('Cafe')], { offline: true });
  await view.rerender(<Partners />);
  expect(screen.getByText('Cafe')).toBeTruthy();
  expect(screen.getByText('No connection. This may be out of date.')).toBeTruthy();
});

test('no empty state while loading', async () => {
  set([], { loading: true });
  await render(<Partners />);
  expect(screen.getByLabelText('Loading partners')).toBeTruthy();
  expect(screen.queryByText('No partners yet')).toBeNull();
});

test('renders no link for a non-http(s) url from legacy data', async () => {
  set([p('Evil', { url: 'javascript:alert(1)' }), p('Ftp', { url: 'ftp://x.ca' })]);
  await render(<Partners />);
  expect(screen.queryByText('Visit website')).toBeNull();
  expect(screen.getByText('Evil')).toBeTruthy();
});

test('offers a way back to the card (members have no tab bar)', async () => {
  set([p('Cafe')]);
  await render(<Partners />);
  await fireEvent.press(screen.getByRole('button', { name: 'Back to my card' }));
  expect(mockReplace).toHaveBeenCalledWith('/');
});
