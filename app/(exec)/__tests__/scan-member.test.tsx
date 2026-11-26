import { act, render, screen } from '@testing-library/react-native';
import ScanMember from '../scan-member';

const mockPush = jest.fn();
let mockOnScan: (t: string) => void = () => {};
let mockFocused = true;
let mockPaused: boolean | undefined;
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn() }),
  useIsFocused: () => mockFocused,
}));
jest.mock('@/scan/QrScanner', () => ({
  QrScanner: (p: { onScan: (t: string) => void }) => {
    mockOnScan = p.onScan;
    mockPaused = (p as { paused?: boolean }).paused;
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

test('after a valid scan the scanner stays paused while unfocused and resumes only on refocus', async () => {
  const view = await render(<ScanMember />);
  await act(async () => mockOnScan('acac:m:abc123'));
  mockFocused = false;
  await view.rerender(<ScanMember />);
  await act(async () => {
    jest.advanceTimersByTime(5000);
  });
  expect(mockPaused).toBe(true);
  await act(async () => mockOnScan('acac:m:abc123'));
  expect(mockPush).toHaveBeenCalledTimes(1);
  mockFocused = true;
  await view.rerender(<ScanMember />);
  expect(mockPaused).toBe(false);
});
