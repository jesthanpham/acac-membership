import { act, fireEvent, render, screen } from '@testing-library/react-native';
import ScanMember from '../../../app/(exec)/scan-member';

const mockPush = jest.fn();
let mockOnScan: (t: string) => void = () => {};
let mockOnError: (p: 'permission' | 'camera') => void = () => {};
let mockMounts = 0;
let mockFocused = true;
let mockUid: string | null = 'exec1';
let mockMounted = false;
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true }),
  useIsFocused: () => mockFocused,
}));
let mockStatus = 'signed-in';
jest.mock('@/auth/useSession', () => ({ useSession: () => ({ status: mockStatus, user: null, uid: mockUid }) }));
jest.mock('@/scan/QrScanner', () => ({
  QrScanner: (p: { onScan: (t: string) => void; onError: typeof mockOnError }) => {
    mockOnScan = p.onScan;
    mockOnError = p.onError;
    jest.requireActual('react').useEffect(() => {
      mockMounts += 1;
    }, []);
    mockMounted = true;
    return null;
  },
}));

beforeEach(() => {
  jest.useFakeTimers();
  mockPush.mockClear();
  mockFocused = true;
  mockUid = 'exec1';
  mockStatus = 'signed-in';
});
afterEach(() => jest.useRealTimers());

test('a non-ACAC QR shows Not an ACAC card for ~2s', async () => {
  await render(<ScanMember />);
  await act(async () => mockOnScan('https://example.com'));
  expect(screen.getByText('Not an ACAC card')).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();
  await act(async () => {
    jest.advanceTimersByTime(2100);
  });
  expect(screen.queryByText('Not an ACAC card')).toBeNull();
});

test('a valid ACAC QR opens the member, saying it came from here', async () => {
  await render(<ScanMember />);
  await act(async () => mockOnScan('acac:m:abc123'));
  expect(mockPush).toHaveBeenCalledWith('/members/abc123?from=scan');
});

test('a card held up right after a wrong code is read without waiting, by the same camera', async () => {
  await render(<ScanMember />);
  const mounts = mockMounts;
  await act(async () => mockOnScan('https://example.com'));
  await act(async () => mockOnScan('acac:m:abc123'));
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('Not an ACAC card')).toBeNull();
  expect(mockMounts).toBe(mounts);
});

test('says what to do before anything is scanned', async () => {
  await render(<ScanMember />);
  expect(screen.getByRole('header', { name: 'Scan card' })).toBeTruthy();
  expect(screen.getByText("Point at the member's QR code")).toBeTruthy();
});

test('a reloaded page whose profile has not arrived yet scans for a known exec, and says it is connecting otherwise', async () => {
  mockStatus = 'loading';
  mockMounted = false;
  const view = await render(<ScanMember />);
  expect(mockMounted).toBe(true);
  await view.unmount();
  mockUid = null;
  mockMounted = false;
  await render(<ScanMember />);
  expect(screen.getByText('Connecting…')).toBeTruthy();
  expect(screen.queryByText('Sign in again to look people up.')).toBeNull();
  expect(mockMounted).toBe(false);
});

test('without a signed-in exec there is no scanner', async () => {
  mockUid = null;
  mockMounted = false;
  await render(<ScanMember />);
  expect(mockMounted).toBe(false);
  expect(screen.getByText('Sign in again to look people up.')).toBeTruthy();
});

test('unfocused: the scanner is unmounted (camera released), no second push, remounts on refocus', async () => {
  const view = await render(<ScanMember />);
  await act(async () => mockOnScan('acac:m:abc123'));
  mockFocused = false;
  mockMounted = false;
  await view.rerender(<ScanMember />);
  await act(async () => {
    jest.advanceTimersByTime(5000);
  });
  expect(mockMounted).toBe(false);
  expect(mockPush).toHaveBeenCalledTimes(1);
  mockFocused = true;
  await view.rerender(<ScanMember />);
  expect(mockMounted).toBe(true);
  await act(async () => mockOnScan('acac:m:def456'));
  expect(mockPush).toHaveBeenLastCalledWith('/members/def456?from=scan');
});

test('two decodes before a re-render push only once', async () => {
  await render(<ScanMember />);
  await act(async () => {
    mockOnScan('acac:m:abc123');
    mockOnScan('acac:m:abc123');
  });
  expect(mockPush).toHaveBeenCalledTimes(1);
});

test.each([
  ['permission', /Camera access is blocked/],
  ['camera', /Could not start the camera/],
] as const)('a %s problem shows a message, and Retry mounts a fresh scanner', async (problem, message) => {
  await render(<ScanMember />);
  const before = mockMounts;
  await act(async () => mockOnError(problem));
  expect(screen.getByText(message)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Retry'));
  expect(screen.queryByText(message)).toBeNull();
  expect(mockMounts).toBe(before + 1);
});
