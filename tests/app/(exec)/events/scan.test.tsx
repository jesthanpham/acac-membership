import { act, fireEvent, render, screen } from '@testing-library/react-native';
import EventScan from '../../../../app/(exec)/events/[id]/scan';

let mockOnScan: (t: string) => void = () => {};
let mockPaused: boolean | undefined;
let mockFocused = true;
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
  useIsFocused: () => mockFocused,
  useLocalSearchParams: () => ({ id: 'ev1' }),
}));
jest.mock('@/scan/QrScanner', () => ({
  QrScanner: (p: { onScan: (t: string) => void; paused?: boolean }) => {
    mockOnScan = p.onScan;
    mockPaused = p.paused;
    return null;
  },
}));
const mockCheckIn = jest.fn();
const mockAddNonMember = jest.fn();
jest.mock('@/data/events', () => ({
  checkIn: (...a: unknown[]) => mockCheckIn(...a),
  addNonMember: (...a: unknown[]) => mockAddNonMember(...a),
  useAttendance: () => ({ members: [], nonMemberCount: 3 }),
}));
jest.mock('@/data/photos', () => ({ photoDownloadUrl: jest.fn(async (p: string) => `https://img/${p}`) }));
jest.mock('@/auth/useSession', () => ({ useSession: () => ({ status: 'signed-in', user: null, uid: 'exec1' }) }));

const alice = { uid: 'alice', name: 'Alice Wu', photoPath: 'photos/alice/1.jpg' };

beforeEach(() => {
  jest.useFakeTimers();
  mockFocused = true;
  mockCheckIn.mockReset();
  mockAddNonMember.mockReset().mockResolvedValue(undefined);
});
afterEach(() => jest.useRealTimers());

const scan = async (text: string) => {
  await act(async () => mockOnScan(text));
};

test('a member shows green, name, Member price, photo; scanner pauses then resumes', async () => {
  mockCheckIn.mockResolvedValue({ outcome: 'member', member: alice });
  await render(<EventScan />);
  await scan('acac:m:alice');
  expect(mockCheckIn).toHaveBeenCalledWith('ev1', 'alice', 'exec1');
  expect(screen.getByText('Alice Wu')).toBeTruthy();
  expect(screen.getByText('Member price')).toBeTruthy();
  expect(screen.getByLabelText('Photo of Alice Wu')).toBeTruthy();
  expect(mockPaused).toBe(true);
  await act(async () => {
    jest.advanceTimersByTime(2100);
  });
  expect(screen.queryByText('Member price')).toBeNull();
  expect(mockPaused).toBe(false);
});

test('not-member shows amber regular price; no photo placeholder', async () => {
  mockCheckIn.mockResolvedValue({ outcome: 'not-member', member: { uid: 'bob', name: 'Bob', photoPath: null } });
  await render(<EventScan />);
  await scan('acac:m:bob');
  expect(screen.getByText('Not a member: regular price')).toBeTruthy();
  expect(screen.getByText('Bob')).toBeTruthy();
  expect(screen.getByText('No photo')).toBeTruthy();
});

test('duplicate shows the first scan time in Toronto time', async () => {
  mockCheckIn.mockResolvedValue({ outcome: 'duplicate', member: alice, firstScannedAt: new Date('2026-09-10T23:05:00Z') });
  await render(<EventScan />);
  await scan('acac:m:alice');
  expect(screen.getByText('Already checked in at 19:05')).toBeTruthy();
});

test('tapping the result dismisses it early', async () => {
  mockCheckIn.mockResolvedValue({ outcome: 'member', member: alice });
  await render(<EventScan />);
  await scan('acac:m:alice');
  await fireEvent.press(screen.getByLabelText('Dismiss result'));
  expect(screen.queryByText('Member price')).toBeNull();
  expect(mockPaused).toBe(false);
});

test('a non-ACAC code shows Not an ACAC card and does not check in', async () => {
  await render(<EventScan />);
  await scan('https://example.com');
  expect(screen.getByText('Not an ACAC card')).toBeTruthy();
  expect(mockCheckIn).not.toHaveBeenCalled();
  await act(async () => {
    jest.advanceTimersByTime(2100);
  });
  expect(screen.queryByText('Not an ACAC card')).toBeNull();
});

test('two decodes at once check in only once', async () => {
  mockCheckIn.mockResolvedValue({ outcome: 'member', member: alice });
  await render(<EventScan />);
  await act(async () => {
    mockOnScan('acac:m:alice');
    mockOnScan('acac:m:alice');
  });
  expect(mockCheckIn).toHaveBeenCalledTimes(1);
});

test('an unknown member shows an error and resumes', async () => {
  mockCheckIn.mockRejectedValue(new Error('Unknown member'));
  await render(<EventScan />);
  await scan('acac:m:ghost');
  expect(screen.getByText('Unknown member')).toBeTruthy();
  await act(async () => {
    jest.advanceTimersByTime(2100);
  });
  expect(screen.queryByText('Unknown member')).toBeNull();
});

test('+1 non-member is always visible, shows the count, and debounces', async () => {
  await render(<EventScan />);
  const btn = screen.getByLabelText('+1 non-member');
  expect(screen.getByText('Non-members: 3')).toBeTruthy();
  await fireEvent.press(btn);
  await fireEvent.press(btn);
  expect(mockAddNonMember).toHaveBeenCalledTimes(1);
  await act(async () => {
    jest.advanceTimersByTime(600);
  });
  await fireEvent.press(screen.getByLabelText('+1 non-member'));
  expect(mockAddNonMember).toHaveBeenCalledTimes(2);
});
