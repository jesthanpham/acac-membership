import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { LiveClock } from '../LiveClock';
import { MembershipCard, type CardState } from '../MembershipCard';

jest.mock('react-native-qrcode-svg', () => {
  const { Text: T } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ value }: { value: string }) => <T testID="qr">{value}</T> };
});

const base = {
  name: 'Jesthan Pham',
  photoUri: 'https://example.com/p.jpg',
  status: 'active' as CardState,
  year: '2026-27',
  photoPending: false,
  qrValue: 'acac:m:u1',
  offsetMs: 0,
};

const reduceMotion = (on: boolean) => jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(on);
beforeEach(() => void reduceMotion(false));
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('an active card shows the name, year, status and QR value', async () => {
  await render(<MembershipCard {...base} />);
  expect(screen.getByRole('header', { name: 'Jesthan Pham' })).toBeTruthy();
  expect(screen.getByText('2026–27')).toBeTruthy();
  expect(screen.getByLabelText('Membership status: Active')).toBeTruthy();
  expect(screen.getByTestId('qr').props.children).toBe('acac:m:u1');
  expect(screen.getByLabelText('Membership QR code for Jesthan Pham')).toBeTruthy();
});

test.each<[CardState, string, string]>([
  ['active-unverified', 'Paid', 'Photo not approved yet. Show photo ID.'],
  ['pending', 'Not paid yet', 'Show this to an exec to pay.'],
  ['expired', 'Expired', 'Show this to an exec to renew.'],
  ['stale', 'Out of date', 'Go online to refresh your card'],
])('a card that is %s says "%s" and what to do, and never "Active"', async (status, word, note) => {
  await render(<MembershipCard {...base} status={status} />);
  expect(screen.getByLabelText(`Membership status: ${word}`)).toBeTruthy();
  expect(screen.getByText(word)).toBeTruthy();
  expect(screen.getByText(note)).toBeTruthy();
  expect(screen.queryByText('Active')).toBeNull();
});

test('pending and expired also say "Not active", so a cashier has the answer in words', async () => {
  const view = await render(<MembershipCard {...base} status="pending" />);
  expect(screen.getByText('Not active')).toBeTruthy();
  await view.rerender(<MembershipCard {...base} status="expired" />);
  expect(screen.getByText('Not active')).toBeTruthy();
});

test('"active" with no approved photo is shown as paid, check ID', async () => {
  await render(<MembershipCard {...base} photoUri={null} photoPending />);
  expect(screen.getByText('Paid')).toBeTruthy();
  expect(screen.getByText('Photo not approved yet. Show photo ID.')).toBeTruthy();
  expect(screen.getByText('No approved photo')).toBeTruthy();
  expect(screen.queryByText('Active')).toBeNull();
});

test('only an active card has the moving sheen, and not under reduced motion', async () => {
  const view = await render(<MembershipCard {...base} />);
  await act(async () => {});
  expect(screen.queryByTestId('shimmer', { includeHiddenElements: true })).not.toBeNull();
  for (const status of ['active-unverified', 'pending', 'expired', 'stale'] as const) {
    await view.rerender(<MembershipCard {...base} status={status} />);
    expect(screen.queryByTestId('shimmer', { includeHiddenElements: true })).toBeNull();
  }
  await view.unmount();
  reduceMotion(true);
  await render(<MembershipCard {...base} />);
  await act(async () => {});
  expect(screen.queryByTestId('shimmer', { includeHiddenElements: true })).toBeNull();
});

test('an offline card says when it was last checked, in Ottawa time; a live one says nothing', async () => {
  const view = await render(<MembershipCard {...base} />);
  expect(screen.queryByText(/Offline/)).toBeNull();
  await view.rerender(<MembershipCard {...base} offlineSince={new Date('2026-12-22T20:05:00Z')} />);
  expect(screen.getByText(/^Offline\. Last checked Dec\.? 22, 15:05$/)).toBeTruthy();
});

test('a photo that fails to load is replaced by initials and says so; a new address gets a fresh try', async () => {
  const view = await render(<MembershipCard {...base} name="Mai Anh Tran" />);
  await fireEvent(screen.getByLabelText('Member photo'), 'error');
  expect(screen.queryByLabelText('Member photo')).toBeNull();
  expect(screen.getByText('MT', { includeHiddenElements: true })).toBeTruthy();
  expect(screen.getByText("Photo didn't load")).toBeTruthy();
  await view.rerender(<MembershipCard {...base} name="Mai Anh Tran" photoUri="https://example.com/2.jpg" />);
  expect(screen.getByLabelText('Member photo')).toBeTruthy();
});

test('an approved photo that is not in hand yet shows initials, not "No approved photo"', async () => {
  await render(<MembershipCard {...base} photoUri={null} />);
  expect(screen.getByText('JP', { includeHiddenElements: true })).toBeTruthy();
  expect(screen.queryByText('No approved photo')).toBeNull();
});

test('an approved photo that could not be downloaded says so', async () => {
  await render(<MembershipCard {...base} photoUri={null} photoFailed />);
  expect(screen.getByText("Photo didn't load")).toBeTruthy();
  expect(screen.queryByText('No approved photo')).toBeNull();
});

test('while the server is asked, a saved card says Checking, not Offline', async () => {
  await render(<MembershipCard {...base} checking offlineSince={new Date('2026-12-22T20:05:00Z')} />);
  expect(screen.getByText('Checking…')).toBeTruthy();
  expect(screen.queryByText(/Offline/)).toBeNull();
});

test('LiveClock shows server time (device + offset) in Ottawa, ticks, and exposes the time by label', async () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-11-26T17:00:00Z')); // 12:00:00 in Ottawa (EST)
  await render(<LiveClock offsetMs={60_000} />);
  expect(screen.getByText('12:01:00')).toBeTruthy();
  expect(screen.getByLabelText('Time now 12:01:00')).toBeTruthy();
  await act(async () => {
    jest.advanceTimersByTime(1000);
  });
  expect(screen.getByText('12:01:01')).toBeTruthy();
  expect(screen.getByLabelText('Time now 12:01:01')).toBeTruthy();
});
