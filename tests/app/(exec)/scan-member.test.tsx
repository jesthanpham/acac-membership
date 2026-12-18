import { act, fireEvent, render, screen } from '@testing-library/react-native';
import ScanMember from '../../../app/(exec)/scan-member';

const mockPush = jest.fn();
let mockOnScan: (t: string) => void = () => {};
let mockOnError: (p: 'permission' | 'camera') => void = () => {};
let mockMounts = 0;
let mockFocused = true;
let mockPaused: boolean | undefined;
let mockMounted = false;
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true }),
  useIsFocused: () => mockFocused,
}));
jest.mock('@/scan/QrScanner', () => ({
  QrScanner: (p: { onScan: (t: string) => void; onError: typeof mockOnError }) => {
    mockOnScan = p.onScan;
    mockOnError = p.onError;
    jest.requireActual('react').useEffect(() => {
      mockMounts += 1;
    }, []);
    mockPaused = (p as { paused?: boolean }).paused;
    mockMounted = true;
    return null;
  },
}));

beforeEach(() => {
  jest.useFakeTimers();
  mockPush.mockClear();
  mockFocused = true;
});
afterEach(() => jest.useRealTimers());

test('a non-ACAC QR shows Not an ACAC card for ~2s, then resumes', async () => {
  await render(<ScanMember />);
  await act(async () => mockOnScan('https://example.com'));
  expect(screen.getByText('Not an ACAC card')).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();
  await act(async () => {
    jest.advanceTimersByTime(2100);
  });
  expect(screen.queryByText('Not an ACAC card')).toBeNull();
});

test('a valid ACAC QR opens the member', async () => {
  await render(<ScanMember />);
  await act(async () => mockOnScan('acac:m:abc123'));
  expect(mockPush).toHaveBeenCalledWith('/members/abc123');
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
  expect(mockPaused).toBe(false);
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
