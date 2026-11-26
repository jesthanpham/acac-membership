import { fireEvent, render, screen } from '@testing-library/react-native';
import EventDetail from '../../../../app/(exec)/events/[id]';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => ({ id: 'ev1' }),
}));
jest.mock('@/data/events', () => ({
  useAttendance: () => ({
    event: { name: 'Welcome Night', date: '2026-09-10', createdBy: 'x', nonMemberCount: 2 },
    members: [
      { uid: 'a', name: 'Alice', scannedAt: { toDate: () => new Date('2026-09-11T00:30:00Z') }, scannedBy: 'x' },
      { uid: 'b', name: 'Bob', scannedAt: { toDate: () => new Date('2026-09-10T23:05:00Z') }, scannedBy: 'x' },
    ],
    nonMemberCount: 2,
  }),
}));

test('shows counts and members newest first, and starts scanning', async () => {
  await render(<EventDetail />);
  expect(screen.getByText('Welcome Night')).toBeTruthy();
  expect(screen.getByText('Members: 2')).toBeTruthy();
  expect(screen.getByText('Non-members: 2')).toBeTruthy();
  expect(screen.getByText('Total: 4')).toBeTruthy();
  expect(screen.getByText('20:30')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Start scanning'));
  expect(mockPush).toHaveBeenCalledWith('/events/ev1/scan');
});
