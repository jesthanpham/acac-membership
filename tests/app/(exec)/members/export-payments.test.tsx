import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { listPayments, listPaymentYears } from '@/data/memberships';
import { formatYear, membershipYear, shiftYear } from '@/domain/membershipYear';
import { saveTextFile } from '@/ui/saveTextFile';
import Members from '../../../../app/(exec)/members/index';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
}));
let mockRole = 'owner';
jest.mock('@/auth/useSession', () => ({ useSession: () => ({ status: 'signed-in', uid: 'exec1', user: { role: mockRole } }) }));
jest.mock('@/ui/saveTextFile', () => ({ saveTextFile: jest.fn(async () => {}) }));
jest.mock('@/data/photos', () => ({ photoObjectUrl: jest.fn(async () => 'blob:x') }));
jest.mock('@/data/memberships', () => ({ listMembers: jest.fn(async () => []), listPayments: jest.fn(), listPaymentYears: jest.fn() }));

const year = membershipYear(new Date());
const label = formatYear(year);
const lastYear = shiftYear(year, -1);
const paid = (over: object = {}) => ({
  name: 'Ann', email: 'ann@x.com', method: 'cash', paidAt: new Date('2026-10-05T18:30:00Z'), recordedBy: 'Exec', year, note: '', ...over,
});
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const open = async () => {
  await render(<Members />);
  await press('Export payments');
};
beforeEach(() => {
  jest.clearAllMocks();
  (listPaymentYears as jest.Mock).mockResolvedValue([year, lastYear]);
  (listPayments as jest.Mock).mockResolvedValue({ rows: [paid()], truncated: false });
});

test('only owners see it', async () => {
  mockRole = 'exec';
  await render(<Members />);
  mockRole = 'owner';
  expect(screen.queryByRole('button', { name: 'Export payments' })).toBeNull();
});

test('saves this year by default, says how much it holds, and closes', async () => {
  (listPayments as jest.Mock).mockResolvedValue({ rows: [paid(), paid({ name: 'Bo' })], truncated: false });
  await open();
  await press('Save CSV');
  const [name, text] = (saveTextFile as jest.Mock).mock.calls[0];
  expect(name).toBe(`acac-payments-${year}.csv`);
  expect(text).toContain('Ann,ann@x.com,cash,2026-10-05 14:30,Exec');
  expect(screen.getByText(`Saved 2 rows for ${label}.`)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Save CSV' })).toBeNull();
});

test('an earlier year can be picked', async () => {
  await open();
  await fireEvent.press(await screen.findByRole('checkbox', { name: formatYear(lastYear) }));
  await press('Save CSV');
  expect(listPayments).toHaveBeenCalledWith(lastYear);
  expect((saveTextFile as jest.Mock).mock.calls[0][0]).toBe(`acac-payments-${lastYear}.csv`);
});

test('this year still works when the other years cannot be read', async () => {
  (listPaymentYears as jest.Mock).mockRejectedValue(new Error('offline'));
  await open();
  expect(await screen.findByText("Couldn't load earlier years. Check your connection.")).toBeTruthy();
  await press('Save CSV');
  expect(listPayments).toHaveBeenCalledWith(year);
});

test('a second tap while it is preparing does nothing', async () => {
  let done!: (v: unknown) => void;
  (listPayments as jest.Mock).mockReturnValue(new Promise((r) => (done = r)));
  await open();
  await press('Save CSV');
  await press('Save CSV');
  expect(listPayments).toHaveBeenCalledTimes(1);
  await act(async () => done({ rows: [paid()], truncated: false }));
  expect(screen.getByText(`Saved 1 row for ${label}.`)).toBeTruthy();
});

test.each([
  ['there are no payments', { rows: [], truncated: false }, `No payments recorded for ${label} yet.`],
  ['there are too many', { rows: [paid()], truncated: true }, `There are too many payments for ${label} to export at once. Nothing was saved.`],
])('saves nothing when %s', async (_n, result, message) => {
  (listPayments as jest.Mock).mockResolvedValue(result);
  await open();
  await press('Save CSV');
  expect(screen.getByText(message)).toBeTruthy();
  expect(saveTextFile).not.toHaveBeenCalled();
});

test('a failed read says so and can be tried again', async () => {
  (listPayments as jest.Mock).mockRejectedValueOnce(new Error('offline'));
  await open();
  await press('Save CSV');
  expect(screen.getByText("Couldn't export the payments. Check your connection and try again.")).toBeTruthy();
  await press('Save CSV');
  expect(screen.getByText(`Saved 1 row for ${label}.`)).toBeTruthy();
});

test('points at rows the treasurer should check', async () => {
  (listPayments as jest.Mock).mockResolvedValue({ rows: [paid(), paid({ name: '(no user record)', note: 'No user record for member ghost' })], truncated: false });
  await open();
  await press('Save CSV');
  expect(screen.getByText(`Saved 2 rows for ${label}. 1 needs a look: see the Note column.`)).toBeTruthy();
  expect((saveTextFile as jest.Mock).mock.calls[0][1]).toContain('No user record for member ghost');
});
