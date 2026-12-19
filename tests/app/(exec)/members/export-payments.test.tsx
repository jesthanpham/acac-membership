import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { listPayments } from '@/data/memberships';
import { membershipYear } from '@/domain/membershipYear';
import { saveTextFile } from '@/ui/saveTextFile';
import Members from '../../../../app/(exec)/members/index';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/ui/saveTextFile', () => ({ saveTextFile: jest.fn(async () => {}) }));
jest.mock('@/data/memberships', () => ({
  searchMembers: jest.fn(async () => []),
  listPhotosWaiting: jest.fn(async () => []),
  listPayments: jest.fn(),
}));

const year = membershipYear(new Date());
const label = year.replace('-', '–');
const paid = (over: object = {}) => ({
  name: 'Ann', email: 'ann@x.com', method: 'cash', paidAt: new Date('2026-10-05T18:30:00Z'), recordedBy: 'Exec', year, note: '', ...over,
});
// Braces matter: returning the handler's promise would make act wait for it.
const press = () => act(async () => {
  fireEvent.press(screen.getByText('Export payments'));
});
beforeEach(() => jest.clearAllMocks());

test('saves a CSV named for the year and says how many payments it holds', async () => {
  (listPayments as jest.Mock).mockResolvedValue({ rows: [paid(), paid({ name: 'Bo' })], truncated: false });
  await render(<Members />);
  await press();
  expect(listPayments).toHaveBeenCalledWith(year);
  const [name, text] = (saveTextFile as jest.Mock).mock.calls[0];
  expect(name).toBe(`acac-payments-${year}.csv`);
  expect(text.startsWith('\uFEFFName,Email,Method')).toBe(true);
  expect(text).toContain('Ann,ann@x.com,cash,2026-10-05 14:30,Exec');
  expect(await screen.findByText(`Saved 2 payments for ${label}.`)).toBeTruthy();
});

test('shows a disabled Preparing… button while it loads', async () => {
  let done!: (v: unknown) => void;
  (listPayments as jest.Mock).mockReturnValue(new Promise((r) => (done = r)));
  await render(<Members />);
  await press();
  const busy = screen.getByRole('button', { name: 'Preparing…' });
  expect(busy.props.accessibilityState?.disabled ?? busy.props['aria-disabled']).toBeTruthy();
  await act(async () => {
    fireEvent.press(busy);
  });
  expect(listPayments).toHaveBeenCalledTimes(1);
  await act(async () => done({ rows: [paid()], truncated: false }));
  expect(await screen.findByText(`Saved 1 payment for ${label}.`)).toBeTruthy();
  expect(screen.getByText('Export payments')).toBeTruthy();
});

test('says so when there are no payments, and saves nothing', async () => {
  (listPayments as jest.Mock).mockResolvedValue({ rows: [], truncated: false });
  await render(<Members />);
  await press();
  expect(await screen.findByText(`No payments recorded for ${label} yet.`)).toBeTruthy();
  expect(saveTextFile).not.toHaveBeenCalled();
});

test('shows an error and can be retried when the read fails', async () => {
  (listPayments as jest.Mock).mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ rows: [paid()], truncated: false });
  await render(<Members />);
  await press();
  expect(await screen.findByText('Could not export payments. Check your connection.')).toBeTruthy();
  expect(saveTextFile).not.toHaveBeenCalled();
  await press();
  expect(await screen.findByText(`Saved 1 payment for ${label}.`)).toBeTruthy();
  expect(screen.queryByText('Could not export payments. Check your connection.')).toBeNull();
});

test('shows an error if the file cannot be saved', async () => {
  (listPayments as jest.Mock).mockResolvedValue({ rows: [paid()], truncated: false });
  (saveTextFile as jest.Mock).mockRejectedValueOnce(new Error('blocked'));
  await render(<Members />);
  await press();
  expect(await screen.findByText('Could not export payments. Check your connection.')).toBeTruthy();
});

test('refuses a partial export when there are too many payments', async () => {
  (listPayments as jest.Mock).mockResolvedValue({ rows: [paid()], truncated: true });
  await render(<Members />);
  await press();
  expect(await screen.findByText(`There are too many payments for ${label} to export at once. Nothing was saved.`)).toBeTruthy();
  expect(saveTextFile).not.toHaveBeenCalled();
});

test('warns when rows have no user record, and the file marks them', async () => {
  (listPayments as jest.Mock).mockResolvedValue({
    rows: [paid(), paid({ name: '(no user record)', email: '', note: 'No user record for member ghost' })],
    truncated: false,
  });
  await render(<Members />);
  await press();
  expect(await screen.findByText(`Saved 2 payments for ${label}. 1 row has no user record. See the Note column.`)).toBeTruthy();
  expect((saveTextFile as jest.Mock).mock.calls[0][1]).toContain('No user record for member ghost');
});
