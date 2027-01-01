import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { listMembers } from '@/data/memberships';
import Members from '../../../../app/(exec)/members/index';

const mockRouter = { push: jest.fn() };
let mockFocus: () => void = () => {};
jest.mock('expo-router', () => {
  const { useEffect, useState } = jest.requireActual('react');
  return {
    useRouter: () => mockRouter,
    useFocusEffect: (cb: () => void) => {
      const [visit, setVisit] = useState(0);
      mockFocus = () => setVisit((n: number) => n + 1);
      useEffect(cb, [cb, visit]);
    },
  };
});
jest.mock('@/auth/useSession', () => ({ useSession: () => ({ status: 'signed-in', uid: 'exec1', user: { role: 'exec' } }) }));
jest.mock('@/data/photos', () => ({ photoObjectUrl: jest.fn(async () => 'blob:x') }));
jest.mock('@/data/memberships', () => ({ listMembers: jest.fn(), listPayments: jest.fn(), listPaymentYears: jest.fn() }));

const m = (name: string, o: object = {}) => {
  const first = name.split(' ')[0].toLowerCase();
  return { uid: first, name, email: `${first}@x.com`, photoPath: null, pendingPhotoPath: null, paid: true, ...o };
};
const everyone = [m('Ann Lee'), m('Bo Tran', { paid: false }), m('Cy Park', { paid: false, pendingPhotoPath: 'photos/cy/1.jpg' })];
const mockList = listMembers as jest.Mock;
const filter = (name: string) => screen.getByRole('checkbox', { name });
const names = () => everyone.map((p) => p.name).filter((n) => screen.queryByText(n));
const search = (q: string) => fireEvent.changeText(screen.getByLabelText('Search'), q);

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  mockList.mockResolvedValue(everyone);
});

test('shows everyone at once with their paid status', async () => {
  await render(<Members />);
  expect(names()).toEqual(['Ann Lee', 'Bo Tran', 'Cy Park']);
  expect(screen.getAllByText('Active')).toHaveLength(1);
  expect(screen.getAllByText('Not paid yet')).toHaveLength(2);
  expect(screen.getAllByText('Photo waiting')).toHaveLength(1);
  await fireEvent.press(screen.getByText('Bo Tran'));
  expect(mockRouter.push).toHaveBeenCalledWith('/members/bo');
});

test('the filters carry counts and filter the list', async () => {
  await render(<Members />);
  expect(filter('All, 3')).toBeChecked();
  expect(screen.getByText('Not paid yet 2')).toBeTruthy();
  await fireEvent.press(filter('Not paid yet, 2'));
  expect(names()).toEqual(['Bo Tran', 'Cy Park']);
  await fireEvent.press(filter('Photos waiting, 1'));
  expect(names()).toEqual(['Cy Park']);
});

test('search finds a last name or an email inside the chosen filter', async () => {
  await render(<Members />);
  await search('tran');
  expect(names()).toEqual(['Bo Tran']);
  await search('ann@');
  expect(names()).toEqual(['Ann Lee']);
  await fireEvent.press(filter('Not paid yet, 2'));
  expect(screen.getByText('Nobody matches “ann@”')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Search everyone' }));
  expect(names()).toEqual(['Ann Lee']);
});

test('while loading it never says that nobody matches', async () => {
  let done!: (rows: object[]) => void;
  mockList.mockReturnValue(new Promise((r) => (done = r)));
  await render(<Members />);
  await search('ann');
  expect(screen.getByLabelText('Loading members')).toBeTruthy();
  expect(screen.queryByText(/Nobody matches/)).toBeNull();
  await act(async () => done(everyone));
  expect(names()).toEqual(['Ann Lee']);
});

test('a failed load is an error with Retry, not an empty list', async () => {
  mockList.mockRejectedValueOnce(new Error('offline'));
  await render(<Members />);
  expect(screen.getByText("Couldn't load members")).toBeTruthy();
  expect(screen.queryByText('No members yet')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Retry' }));
  expect(names()).toHaveLength(3);
});

test('coming back to the screen reads the list again', async () => {
  await render(<Members />);
  mockList.mockResolvedValue([m('Ann Lee'), m('Bo Tran'), m('Cy Park')]);
  await act(async () => mockFocus());
  expect(screen.getAllByText('Active')).toHaveLength(3);
});

test('a failed refresh keeps the old list and says it may be old', async () => {
  await render(<Members />);
  mockList.mockRejectedValueOnce(new Error('offline'));
  await act(async () => mockFocus());
  expect(names()).toHaveLength(3);
  expect(screen.getByText("Couldn't refresh. This list may be out of date.")).toBeTruthy();
});

test('Scan card is there, and the links that are tabs now are not', async () => {
  await render(<Members />);
  await fireEvent.press(screen.getByRole('button', { name: 'Scan card' }));
  expect(mockRouter.push).toHaveBeenCalledWith('/scan-member');
  for (const old of ['Events', 'Partners', 'Import list']) expect(screen.queryByText(old)).toBeNull();
});
