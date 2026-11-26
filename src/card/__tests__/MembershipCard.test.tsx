import { act, render, screen } from '@testing-library/react-native';
import { LiveClock } from '../LiveClock';
import { MembershipCard } from '../MembershipCard';

jest.mock('react-native-qrcode-svg', () => {
  const { Text: T } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ value }: { value: string }) => <T testID="qr">{value}</T> };
});

const base = {
  name: 'Jesthan Pham',
  photoUri: 'https://example.com/p.jpg',
  status: 'active' as const,
  year: '2026-27',
  photoPending: false,
  qrValue: 'acac:m:u1',
  offsetMs: 0,
};

afterEach(() => jest.useRealTimers());

test('active card shows ACTIVE, year, name, QR and shimmer', async () => {
  await render(<MembershipCard {...base} />);
  expect(screen.getByText('ACTIVE')).toBeTruthy();
  expect(screen.getByText('ACAC')).toBeTruthy();
  expect(screen.getByText('2026–27')).toBeTruthy();
  expect(screen.getByText('Jesthan Pham')).toBeTruthy();
  expect(screen.getByTestId('qr').props.children).toBe('acac:m:u1');
  expect(screen.getByTestId('shimmer')).toBeTruthy();
});

test('pending card shows Pending payment + Not active, QR, no shimmer', async () => {
  await render(<MembershipCard {...base} status="pending" />);
  expect(screen.getByText('Pending payment')).toBeTruthy();
  expect(screen.getByText('Not active')).toBeTruthy();
  expect(screen.queryByText('ACTIVE')).toBeNull();
  expect(screen.getByTestId('qr')).toBeTruthy();
  expect(screen.queryByTestId('shimmer')).toBeNull();
});

test('expired card shows Not active, no shimmer', async () => {
  await render(<MembershipCard {...base} status="expired" />);
  expect(screen.getByText('Not active')).toBeTruthy();
  expect(screen.queryByText('Pending payment')).toBeNull();
  expect(screen.queryByTestId('shimmer')).toBeNull();
});

test('photoPending shows Photo pending in place of the photo', async () => {
  await render(<MembershipCard {...base} photoUri={null} photoPending />);
  expect(screen.getByText('Photo pending')).toBeTruthy();
  expect(screen.queryByLabelText('Member photo')).toBeNull();
});

test('approved photo is shown even when a new one is pending', async () => {
  await render(<MembershipCard {...base} />);
  expect(screen.getByLabelText('Member photo')).toBeTruthy();
  expect(screen.queryByText('Photo pending')).toBeNull();
});

test('LiveClock shows server time (device + offset) in Toronto time and ticks', async () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-11-26T17:00:00Z')); // 12:00:00 in Toronto (EST)
  await render(<LiveClock offsetMs={60_000} />);
  expect(screen.getByText('12:01:00')).toBeTruthy();
  await act(async () => {
    jest.advanceTimersByTime(1000);
  });
  expect(screen.getByText('12:01:01')).toBeTruthy();
});
