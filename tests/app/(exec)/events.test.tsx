import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createEvent, useEvents } from '@/data/events';
import { SaveTimeoutError } from '@/data/saving';
import { clearFocused, focused } from '@/ui/__tests__/focused';
import { FOCUS_DELAY_MS } from '@/ui/useInvalidFocus';
import Events from '../../../app/(exec)/events/index';

const mockRouter = { push: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('@/firebase', () => ({ db: {} }));
let mockRole = 'owner';
jest.mock('@/auth/useSession', () => ({ useSession: () => ({ status: 'signed-in', uid: 'exec1', user: { role: mockRole } }) }));
jest.mock('@/data/events', () => ({ useEvents: jest.fn(), createEvent: jest.fn() }));

const set = (state: object) => (useEvents as jest.Mock).mockReturnValue({ events: [], loaded: true, error: false, offline: false, ...state });
const event = { id: 'e1', name: 'Mooncake Night', date: '2026-01-16', createdBy: 'exec1', nonMemberCount: 0 };
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const fill = async (name: string, date: string) => {
  await render(<Events />);
  await press('New event');
  await fireEvent.changeText(screen.getByLabelText('Event name'), name);
  await fireEvent.changeText(screen.getByLabelText('Event date'), date);
  await press('Create event');
};

beforeEach(() => {
  jest.clearAllMocks();
  mockRole = 'owner';
  set({});
  (createEvent as jest.Mock).mockResolvedValue('new1');
});

test('loading, offline and empty lists read differently', async () => {
  set({ loaded: false });
  const view = await render(<Events />);
  expect(screen.getByLabelText('Loading events')).toBeTruthy();
  expect(screen.queryByText('No events yet')).toBeNull();
  set({ error: true });
  await view.rerender(<Events />);
  expect(screen.getByText("Couldn't load events")).toBeTruthy();
  expect(screen.queryByText('No events yet')).toBeNull();
  set({ offline: true });
  await view.rerender(<Events />);
  expect(screen.getByText('No connection')).toBeTruthy();
  expect(screen.queryByText('No events yet')).toBeNull();
  set({});
  await view.rerender(<Events />);
  expect(screen.getByText('No events yet')).toBeTruthy();
});

test('an exec sees the events but cannot make one', async () => {
  mockRole = 'exec';
  const view = await render(<Events />);
  expect(screen.getByText('They show up here once an owner creates one.')).toBeTruthy();
  set({ events: [event] });
  await view.rerender(<Events />);
  expect(screen.getByText('Mooncake Night')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'New event' })).toBeNull();
});

test('lists events with readable dates, and is a first page with no way back', async () => {
  set({ events: [event] });
  await render(<Events />);
  expect(screen.getByText('Fri, Jan 16, 2026')).toBeTruthy();
  expect(screen.queryByText('2026-01-16')).toBeNull();
  expect(screen.queryByRole('button', { name: /^Back/ })).toBeNull();
  await fireEvent.press(screen.getByText('Mooncake Night'));
  expect(mockRouter.push).toHaveBeenCalledWith('/events/e1');
});

test.each([{ error: true }, { offline: true }])('keeps the list up when the connection drops (%p)', async (state) => {
  set({ events: [event], ...state });
  await render(<Events />);
  expect(screen.getByText('Mooncake Night')).toBeTruthy();
  expect(screen.getByText('No connection. This may be out of date.')).toBeTruthy();
});

test('creates an event and opens it', async () => {
  await fill('  Gala ', '2027-02-28');
  expect(createEvent).toHaveBeenCalledWith('Gala', '2027-02-28', 'exec1');
  expect(mockRouter.push).toHaveBeenCalledWith('/events/new1');
});

test.each([
  ['no name', ' ', '2027-02-28', 'Give the event a name.'],
  ['a long name', 'x'.repeat(121), '2027-02-28', 'Use 120 characters or fewer.'],
  ['a day that does not exist', 'Gala', '2027-02-30', 'Pick a real date.'],
  ['no date', 'Gala', '', 'Pick a real date.'],
])('refuses %s', async (_n, name, date, message) => {
  await fill(name, date);
  expect(screen.getByText(message)).toBeTruthy();
  expect(createEvent).not.toHaveBeenCalled();
});

test('Enter in a field creates the event', async () => {
  await render(<Events />);
  await press('New event');
  await fireEvent.changeText(screen.getByLabelText('Event name'), 'Gala');
  await fireEvent(screen.getByLabelText('Event name'), 'submitEditing');
  expect(createEvent).toHaveBeenCalledTimes(1);
});

test('a refused form moves focus to the first field to fix', async () => {
  clearFocused();
  await fill('Gala', '2027-02-30');
  await act(() => new Promise((r) => setTimeout(r, FOCUS_DELAY_MS + 10)));
  expect(focused()).toEqual(['Event date']);
});

test('a failed create keeps what was typed', async () => {
  (createEvent as jest.Mock).mockRejectedValueOnce(new Error('x'));
  await fill('Gala', '2027-02-28');
  expect(screen.getByText("Couldn't create the event. Try again.")).toBeTruthy();
  expect(screen.getByDisplayValue('Gala')).toBeTruthy();
});

test('after a timeout it says to look for the event first, since it may be there', async () => {
  (createEvent as jest.Mock).mockRejectedValueOnce(new SaveTimeoutError(true));
  await fill('Gala', '2027-02-28');
  expect(screen.getByText(/Look for it in the list before you try again/)).toBeTruthy();
});

test('tapping Create twice makes one event', async () => {
  let finish!: (id: string) => void;
  (createEvent as jest.Mock).mockReturnValueOnce(new Promise((r) => (finish = r)));
  await fill('Gala', '2027-02-28');
  await press('Create event');
  expect(createEvent).toHaveBeenCalledTimes(1);
  await act(async () => finish('new1'));
});
