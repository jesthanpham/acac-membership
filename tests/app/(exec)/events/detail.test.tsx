import { fireEvent, render, screen } from '@testing-library/react-native';
import { deleteEvent, updateEvent, useAttendance } from '@/data/events';
import EventDetail from '../../../../app/(exec)/events/[id]';

const mockCalls: string[] = [];
const mockRouter = { push: jest.fn((to: string) => void mockCalls.push(to)), dismissTo: jest.fn() };
let mockRole = 'exec';
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, useLocalSearchParams: () => ({ id: 'ev1' }) }));
jest.mock('@/firebase', () => ({ db: {} }));
jest.mock('@/scan/feedback', () => ({ unlockSound: () => void mockCalls.push('sound on') }));
jest.mock('@/auth/useSession', () => ({ useSession: () => ({ status: 'signed-in', uid: 'x', user: { role: mockRole } }) }));
jest.mock('@/data/events', () => ({
  OWNER_ONLY_DELETE: 'Only an owner can delete an event.',
  useAttendance: jest.fn(),
  updateEvent: jest.fn(async () => {}),
  deleteEvent: jest.fn(async () => {}),
}));

const ready = {
  event: { name: 'Welcome Night', date: '2026-09-10', createdBy: 'x', nonMemberCount: 2 },
  members: [
    { uid: 'a', name: 'Alice', scannedAt: { toDate: () => new Date('2026-09-11T00:30:00Z') }, scannedBy: 'x' },
    { uid: 'b', name: 'Bob', scannedAt: { toDate: () => new Date('2026-09-10T23:05:00Z') }, scannedBy: 'x' },
  ],
  nonMemberCount: 2, loading: false, error: false, offline: false, missing: false,
};
const none = { ...ready, event: null, members: [], nonMemberCount: 0 };
const set = (s: object) => (useAttendance as jest.Mock).mockReturnValue(s);
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const confirmDelete = () => fireEvent.press(screen.getAllByRole('button', { name: 'Delete event' }).at(-1)!);
const canScan = () => screen.queryByRole('button', { name: 'Start scanning' }) !== null;

beforeEach(() => {
  jest.clearAllMocks();
  mockCalls.length = 0;
  mockRole = 'exec';
  set(ready);
});

test('shows the date, counts and check-in times', async () => {
  await render(<EventDetail />);
  expect(screen.getByText('Thu, Sep 10, 2026')).toBeTruthy();
  expect(screen.getByLabelText('Members: 2')).toBeTruthy();
  expect(screen.getByLabelText('Non-members: 2')).toBeTruthy();
  expect(screen.getByLabelText('Total: 4')).toBeTruthy();
  expect(screen.getByText('Alice')).toBeTruthy();
  expect(screen.getByText('8:30 pm')).toBeTruthy();
});

test('Start scanning turns the sound on during the tap, then opens the scanner', async () => {
  await render(<EventDetail />);
  await press('Start scanning');
  expect(mockCalls).toEqual(['sound on', '/events/ev1/scan']);
});

test('an event that does not exist says so and cannot be scanned for', async () => {
  set({ ...none, missing: true });
  await render(<EventDetail />);
  expect(screen.getByText("This event doesn't exist")).toBeTruthy();
  expect(canScan()).toBe(false);
  await press('Back to events');
  expect(mockRouter.dismissTo).toHaveBeenCalledWith('/events');
});

test('loading shows no numbers and no scanning', async () => {
  set({ ...none, loading: true });
  await render(<EventDetail />);
  expect(screen.getByLabelText('Loading event')).toBeTruthy();
  expect(screen.queryByText('0')).toBeNull();
  expect(canScan()).toBe(false);
});

test('an event that cannot be read is an error, not a missing one', async () => {
  set({ ...none, error: true });
  await render(<EventDetail />);
  expect(screen.getByText("Couldn't load this event")).toBeTruthy();
  expect(canScan()).toBe(false);
});

test.each([{ error: true }, { offline: true }])('warns when the connection drops but keeps the last numbers (%p)', async (state) => {
  set({ ...ready, ...state });
  await render(<EventDetail />);
  expect(screen.getByText('No connection. This may be out of date.')).toBeTruthy();
  expect(screen.getByLabelText('Total: 4')).toBeTruthy();
});

test('offline with nothing to show says so', async () => {
  set({ ...none, offline: true });
  await render(<EventDetail />);
  expect(screen.getByText('No connection')).toBeTruthy();
  expect(canScan()).toBe(false);
});

test('offline before the check-ins came, it does not claim there are none', async () => {
  set({ ...ready, members: [], offline: true });
  await render(<EventDetail />);
  expect(screen.getByLabelText('Members: –')).toBeTruthy();
  expect(screen.getByLabelText('Non-members: 2')).toBeTruthy();
  expect(screen.queryByText('No members checked in yet.')).toBeNull();
});

test('renames an event', async () => {
  await render(<EventDetail />);
  await press('Edit event');
  await fireEvent.changeText(screen.getByDisplayValue('Welcome Night'), 'Frosh Night');
  await press('Save changes');
  expect(updateEvent).toHaveBeenCalledWith('ev1', { name: 'Frosh Night', date: '2026-09-10' });
  expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
});

test('a failed rename keeps the form open', async () => {
  (updateEvent as jest.Mock).mockRejectedValueOnce(new Error('x'));
  await render(<EventDetail />);
  await press('Edit event');
  await press('Save changes');
  expect(screen.getByText("Couldn't save the event. Try again.")).toBeTruthy();
});

test('an exec is not offered Delete', async () => {
  await render(<EventDetail />);
  expect(screen.queryByRole('button', { name: 'Delete event' })).toBeNull();
});

test('an owner deletes after confirming, then lands on the list', async () => {
  mockRole = 'owner';
  await render(<EventDetail />);
  await press('Delete event');
  expect(screen.getByText(/deletes the event and its 2 check-ins for good/)).toBeTruthy();
  expect(deleteEvent).not.toHaveBeenCalled();
  await confirmDelete();
  expect(deleteEvent).toHaveBeenCalledWith('ev1');
  expect(mockRouter.dismissTo).toHaveBeenCalledWith('/events');
});

test('a failed delete stays on the page and says so', async () => {
  mockRole = 'owner';
  (deleteEvent as jest.Mock).mockRejectedValueOnce(new Error('x'));
  await render(<EventDetail />);
  await press('Delete event');
  await confirmDelete();
  expect(screen.getByText("Couldn't delete the event. Try again.")).toBeTruthy();
  expect(mockRouter.dismissTo).not.toHaveBeenCalled();
});
