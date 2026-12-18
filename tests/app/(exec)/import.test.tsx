import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as DocumentPicker from 'expo-document-picker';
import { importMembers } from '@/data/imports';
import { formatYear, membershipYear } from '@/domain/membershipYear';
import ImportScreen from '../../../app/(exec)/import';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => false) };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('@/data/imports', () => ({ importMembers: jest.fn(async () => ({ added: 2, renewed: 3, skipped: 1 })) }));

const year = membershipYear(new Date());
beforeEach(() => jest.clearAllMocks());

const paste = (text: string) => fireEvent.changeText(screen.getByPlaceholderText('Paste CSV here (name,email)'), text);

test('shows the year and keeps Import disabled with nothing pasted', async () => {
  await render(<ImportScreen />);
  expect(screen.getByText(`Importing for ${formatYear(year)}`)).toBeTruthy();
  expect(screen.getByLabelText('Import').props.accessibilityState?.disabled).toBe(true);
});

test('previews good rows and errors with line numbers', async () => {
  await render(<ImportScreen />);
  await act(async () => paste('name,email\nAl,a@x.ca\nBo,nope\nCy,c@x.ca'));
  expect(screen.getByText('2 members ready to import')).toBeTruthy();
  expect(screen.getByText('Line 3: Not a valid email')).toBeTruthy();
  expect(screen.getByText('Al · a@x.ca')).toBeTruthy();
  expect(screen.getByLabelText('Import').props.accessibilityState?.disabled).toBeFalsy();
});

test('an unclosed quote is reported with its line', async () => {
  await render(<ImportScreen />);
  await act(async () => paste('name,email\nAl,a@x.ca\n"Bo,b@x.ca\nCy,c@x.ca'));
  expect(screen.getByText('1 member ready to import')).toBeTruthy();
  expect(screen.getByText(/^Line 3: Unclosed quote/)).toBeTruthy();
});

test('only the first 10 rows are previewed', async () => {
  await render(<ImportScreen />);
  const lines = Array.from({ length: 12 }, (_, i) => `N${i},e${i}@x.ca`).join('\n');
  await act(async () => paste(`name,email\n${lines}`));
  expect(screen.getByText('12 members ready to import')).toBeTruthy();
  expect(screen.getByText('N9 · e9@x.ca')).toBeTruthy();
  expect(screen.queryByText('N10 · e10@x.ca')).toBeNull();
});

test('Import calls importMembers and shows the result', async () => {
  await render(<ImportScreen />);
  await act(async () => paste('name,email\nAl,a@x.ca\nBo,b@x.ca'));
  await act(async () => fireEvent.press(screen.getByLabelText('Import')));
  expect(importMembers).toHaveBeenCalledWith([{ name: 'Al', email: 'a@x.ca' }, { name: 'Bo', email: 'b@x.ca' }], year);
  expect(await screen.findByText('Added 2 · Renewed 3 (from an earlier year) · Skipped 1 (already imported)')).toBeTruthy();
});

test('shows an error when the import fails', async () => {
  (importMembers as jest.Mock).mockRejectedValueOnce(new Error('x'));
  await render(<ImportScreen />);
  await act(async () => paste('name,email\nAl,a@x.ca'));
  await act(async () => fireEvent.press(screen.getByLabelText('Import')));
  expect(await screen.findByText('Import did not finish. Check your connection and press Import again. Anyone already imported will be skipped.')).toBeTruthy();
});

test('a picked file is read as text into the preview', async () => {
  (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'blob:x', name: 'list.csv', file: { text: async () => 'Name,Email\nDee,d@x.ca' } }],
  });
  await render(<ImportScreen />);
  await act(async () => fireEvent.press(screen.getByLabelText('Choose CSV file')));
  expect(await screen.findByText('1 member ready to import')).toBeTruthy();
});

test('Back to members with no history (Members tab opened here) goes to the members list', async () => {
  await render(<ImportScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Back to members' }));
  expect(mockRouter.back).not.toHaveBeenCalled();
  expect(mockRouter.replace).toHaveBeenCalledWith('/members');
});
