import { render, screen } from '@testing-library/react-native';
import { useEvents } from '@/data/events';
import Events from '../../../app/(exec)/events/index';

jest.mock('@/firebase', () => ({ db: {} }));
jest.mock('@/auth/useSession', () => ({ useSession: () => ({ status: 'signed-in', user: null, uid: 'exec1' }) }));
jest.mock('@/data/events', () => ({ useEvents: jest.fn(), createEvent: jest.fn() }));

const set = (state: object) => (useEvents as jest.Mock).mockReturnValue({ events: [], loaded: true, error: false, ...state });

beforeEach(() => jest.clearAllMocks());

test('says it is loading, not "No events yet", before the first snapshot', async () => {
  set({ loaded: false });
  await render(<Events />);
  expect(screen.getByText('Loading events…')).toBeTruthy();
  expect(screen.queryByText('No events yet.')).toBeNull();
});

test('shows a connection error instead of an empty list when the listener fails', async () => {
  set({ error: true });
  await render(<Events />);
  expect(screen.getByText('Could not load events. Check your connection.')).toBeTruthy();
  expect(screen.queryByText('No events yet.')).toBeNull();
});

test('says there are no events once loaded and empty', async () => {
  set({});
  await render(<Events />);
  expect(screen.getByText('No events yet.')).toBeTruthy();
});

test('lists events', async () => {
  set({ events: [{ id: 'e1', name: 'Mooncake Night', date: '2026-09-17', createdBy: 'exec1', nonMemberCount: 0 }] });
  await render(<Events />);
  expect(screen.getByText('Mooncake Night')).toBeTruthy();
  expect(screen.getByText('2026-09-17')).toBeTruthy();
});
