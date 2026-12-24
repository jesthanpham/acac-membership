import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { LiveClock } from '../LiveClock';
import { isLongName, MembershipCard, type CardState } from '../MembershipCard';

jest.mock('react-native-qrcode-svg', () => {
  const { Text: T } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ value }: { value: string }) => <T testID="qr">{value}</T> };
});

const base = {
  name: 'Jesthan Pham',
  memberNo: 142 as number | null,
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

test('an active card shows the name, member number, year, last day, status and QR value', async () => {
  await render(<MembershipCard {...base} />);
  expect(screen.getByRole('header', { name: 'Jesthan Pham' })).toBeTruthy();
  for (const words of ['Member no.', '0142', 'Membership year', '2026–27', 'Valid until', 'Aug 31, 2027', 'Scan at the door']) expect(screen.getByText(words)).toBeTruthy();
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
  expect(screen.queryByText('Scan at the door')).toBeNull();
  expect(screen.queryByText('Active')).toBeNull();
});

test('a card that is not valid never gives a last day that reads as a promise', async () => {
  const view = await render(<MembershipCard {...base} status="pending" memberNo={null} />);
  expect(screen.getByText('None yet')).toBeTruthy();
  expect(screen.getByText('Starts when paid')).toBeTruthy();
  expect(screen.queryByText(/Aug 31/)).toBeNull();
  await view.rerender(<MembershipCard {...base} status="stale" />);
  expect(screen.getByText("Can't confirm")).toBeTruthy();
  expect(screen.queryByText(/Aug 31/)).toBeNull();
  await view.rerender(<MembershipCard {...base} status="expired" year="2025-26" />);
  expect(screen.getByText('Aug 31, 2026')).toBeTruthy();
});

test('a name gets the smaller size only when two large lines are not enough', () => {
  for (const name of ['Mei Chen', 'Christopher Montgomery', '陈 伟']) expect([name, isLongName(name)]).toEqual([name, false]);
  for (const name of ['Maria Alexandra Konstantinopoulos', 'Wolfeschlegelsteinhausenbergerdorff Lee', 'Nguyen Thi Minh Khai Phuong Anh Thu Trang']) {
    expect([name, isLongName(name)]).toEqual([name, true]);
  }
});

test('"active" with no approved photo is shown as paid, check ID', async () => {
  await render(<MembershipCard {...base} photoUri={null} photoPending />);
  expect(screen.getByText('Paid')).toBeTruthy();
  expect(screen.getByText('Photo not approved yet. Show photo ID.')).toBeTruthy();
  expect(screen.getByText('No approved photo')).toBeTruthy();
  expect(screen.queryByText('Active')).toBeNull();
});

test('every state has the ticking clock, outside the announced status so it is not read out every second', async () => {
  const view = await render(<MembershipCard {...base} />);
  for (const status of ['active', 'active-unverified', 'pending', 'expired', 'stale'] as const) {
    await view.rerender(<MembershipCard {...base} status={status} />);
    expect(screen.getByLabelText(/^Time now /)).toBeTruthy();
    expect(within(screen.getByLabelText(/^Membership status: /)).queryByLabelText(/^Time now /)).toBeNull();
  }
});

test('an offline card says when it was last checked, in Ottawa time; a live one says nothing', async () => {
  const view = await render(<MembershipCard {...base} />);
  expect(screen.queryByText(/Offline/)).toBeNull();
  await view.rerender(<MembershipCard {...base} offlineSince={new Date('2026-12-22T20:05:00Z')} />);
  expect(screen.getByText(/^Offline\. Last checked Dec\.? 22, 15:05$/)).toBeTruthy();
});

test('a photo that fails to load is replaced by the plain tile and says so; a new address gets a fresh try', async () => {
  const view = await render(<MembershipCard {...base} name="Mai Anh Tran" />);
  await fireEvent(screen.getByLabelText('Member photo'), 'error');
  expect(screen.queryByLabelText('Member photo')).toBeNull();
  expect(screen.getByText("Photo didn't load")).toBeTruthy();
  await view.rerender(<MembershipCard {...base} name="Mai Anh Tran" photoUri="https://example.com/2.jpg" />);
  expect(screen.getByLabelText('Member photo')).toBeTruthy();
});

test('an approved photo that is not in hand yet shows the plain tile, not "No approved photo"', async () => {
  await render(<MembershipCard {...base} photoUri={null} />);
  expect(screen.queryByLabelText('Member photo')).toBeNull();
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
