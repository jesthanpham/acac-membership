import { act, render, screen } from '@testing-library/react-native';
import ScanMember from '../scan-member';

const mockPush = jest.fn();
let mockOnScan: (t: string) => void = () => {};
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, back: jest.fn() }) }));
jest.mock('@/scan/QrScanner', () => ({
  QrScanner: (p: { onScan: (t: string) => void }) => {
    mockOnScan = p.onScan;
    return null;
  },
}));

beforeEach(() => {
  jest.useFakeTimers();
  mockPush.mockClear();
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
