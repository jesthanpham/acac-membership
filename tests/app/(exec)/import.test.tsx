import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import * as DocumentPicker from 'expo-document-picker';
import { importMemberList } from '@/data/imports';
import { formatYear, membershipYear, shiftYear } from '@/domain/membershipYear';
import { NO_SERVER_TIME } from '@/domain/serverClock';
import ImportScreen from '../../../app/(exec)/import';

const mockRouter = { push: jest.fn(), dismissTo: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
let mockRole = 'owner';
jest.mock('@/auth/useSession', () => ({ useSession: () => ({ status: 'signed-in', uid: 'exec1', user: { name: 'Exec One', role: mockRole } }) }));
jest.mock('@/data/imports', () => ({ importMemberList: jest.fn() }));

const year = membershipYear(new Date());
const label = formatYear(year);
const report = (o: object = {}) => ({ year, imported: 0, renewed: 0, linked: 0, skipped: 0, failed: [], chunks: [], ...o });
const mockImport = importMemberList as jest.Mock;
beforeEach(() => {
  jest.clearAllMocks();
  mockImport.mockResolvedValue(report({ imported: 2 }));
});

const paste = (text: string) => fireEvent.changeText(screen.getByLabelText('Or paste the list'), text);
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
/** Paste, press the page's Import button, then confirm. */
const importTwo = async () => {
  await render(<ImportScreen />);
  await paste('name,email\nAl,a@x.ca\nBo,b@x.ca');
  await press('Import 2 people');
  await press('Import');
};

test('an exec who opens the address is told it is for owners', async () => {
  mockRole = 'exec';
  await render(<ImportScreen />);
  mockRole = 'owner';
  expect(screen.getByText('Only an owner can use this page')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
});

test('nothing can be imported before there is a list', async () => {
  await render(<ImportScreen />);
  expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled();
});

test('previews the people and folds the bad lines into one list', async () => {
  await render(<ImportScreen />);
  await paste('name,email\nAl,a@x.ca\nBo,nope\n,d@x.ca\nCy,c@x.ca');
  expect(screen.getByLabelText('Ready to import: 2')).toBeTruthy();
  expect(screen.getByLabelText('Lines skipped: 2')).toBeTruthy();
  expect(screen.getByText('a@x.ca')).toBeTruthy();
  expect(screen.queryByText('Line 3: Not a valid email')).toBeNull();
  await press('2 lines will be skipped');
  expect(screen.getByText('Line 3: Not a valid email')).toBeTruthy();
  expect(screen.getByText('Line 4: Missing name')).toBeTruthy();
});

test('a list with no email column says so and cannot be imported', async () => {
  await render(<ImportScreen />);
  await paste('name,phone\nAl,613');
  expect(screen.getByText('Nobody to import. Line 1: No email column.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled();
});

test('shows the first few rows and how many more there are', async () => {
  await render(<ImportScreen />);
  await paste(`name,email\n${Array.from({ length: 12 }, (_, i) => `N${i},e${i}@x.ca`).join('\n')}`);
  expect(screen.getByText('e4@x.ca')).toBeTruthy();
  expect(screen.queryByText('e5@x.ca')).toBeNull();
  expect(screen.getByText('and 7 more')).toBeTruthy();
});

test('asks first, and Cancel imports nothing', async () => {
  await render(<ImportScreen />);
  await paste('name,email\nAl,a@x.ca\nBo,b@x.ca');
  await press('Import 2 people');
  expect(screen.getByText(`Import 2 people for ${label}?`)).toBeTruthy();
  await press('Cancel');
  expect(mockImport).not.toHaveBeenCalled();
  expect(screen.queryByText(`Import 2 people for ${label}?`)).toBeNull();
});

test('imports as the signed-in exec and leaves a summary up', async () => {
  mockImport.mockResolvedValue(report({ imported: 1, renewed: 1, linked: 1, skipped: 4 }));
  await importTwo();
  expect(mockImport.mock.calls[0][0]).toEqual([{ name: 'Al', email: 'a@x.ca' }, { name: 'Bo', email: 'b@x.ca' }]);
  expect(mockImport.mock.calls[0][1]).toMatchObject({ execUid: 'exec1', execName: 'Exec One', year });
  expect(await screen.findByText(`Imported 2 people for ${label}.`)).toBeTruthy();
  expect(screen.getByLabelText('New: 1')).toBeTruthy();
  expect(screen.getByLabelText('Renewed: 1')).toBeTruthy();
  expect(screen.getByLabelText('Already listed: 4')).toBeTruthy();
  expect(screen.getByText(/^1 person already had an account matched last year/)).toBeTruthy();
  await press('Import another list');
  expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled();
});

test("next year's list can be loaded early", async () => {
  const next = shiftYear(year, 1);
  await render(<ImportScreen />);
  await fireEvent.press(screen.getByText(`Next year, ${formatYear(next)}`));
  await paste('name,email\nAl,a@x.ca');
  await press('Import 1 person');
  expect(screen.getByText(`Import 1 person for ${formatYear(next)}?`)).toBeTruthy();
  expect(screen.getByText(/stay on this year's list, so import them again later/)).toBeTruthy();
  await press('Import');
  expect(mockImport.mock.calls[0][1].year).toBe(next);
});

test('counts up while groups are saved', async () => {
  let finish!: (r: object) => void;
  mockImport.mockReturnValue(new Promise((r) => (finish = r)));
  await importTwo();
  expect(screen.getByText(/^Importing. 0 saved so far/)).toBeTruthy();
  await act(async () => mockImport.mock.calls[0][1].onChunk({ imported: 90, renewed: 10, linked: 0, failed: [], reason: null }));
  expect(screen.getByText(/^Importing. 100 saved so far/)).toBeTruthy();
  await act(async () => finish(report({ imported: 100 })));
  expect(screen.queryByText(/^Importing/)).toBeNull();
});

test('names who failed and why, and tries only them again', async () => {
  const bo = { name: 'Bo', email: 'b@x.ca' };
  mockImport.mockResolvedValueOnce(report({ imported: 1, failed: [bo], chunks: [{ imported: 0, renewed: 0, linked: 0, failed: [bo], reason: 'No connection.' }] }));
  await importTwo();
  expect(await screen.findByText("1 person couldn't be imported. The other 1 person went through.")).toBeTruthy();
  expect(screen.getByText('No connection.')).toBeTruthy();
  expect(screen.getByText('Bo (b@x.ca)')).toBeTruthy();
  mockImport.mockResolvedValueOnce(report({ imported: 1 }));
  await press('Try 1 person again');
  expect(mockImport.mock.calls[1][0]).toEqual([bo]);
  expect(screen.getByText(`Imported 2 people for ${label}.`)).toBeTruthy();
  expect(screen.queryByText('Bo (b@x.ca)')).toBeNull();
});

test('keeps the list when the import could not start', async () => {
  mockImport.mockRejectedValue(new Error('offline'));
  await importTwo();
  expect(await screen.findByText(/^Couldn't start the import, so nothing was saved/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Import 2 people' })).toBeEnabled();
});

test('says so when the date could not be checked', async () => {
  mockImport.mockRejectedValue(new Error(NO_SERVER_TIME));
  await importTwo();
  expect(await screen.findByText(NO_SERVER_TIME)).toBeTruthy();
});

test('people left on this year\'s list are named, and not counted as already listed', async () => {
  const kept = [{ name: 'Al', email: 'a@x.ca', why: 'not-signed-up' }, { name: 'Bo', email: 'b@x.ca', why: 'matched' }];
  mockImport.mockResolvedValue(report({ skipped: 3, kept }));
  await importTwo();
  expect(await screen.findByText(`Nobody new was added to the ${label} list.`)).toBeTruthy();
  expect(screen.queryByText(/^Everyone was already/)).toBeNull();
  expect(screen.getByLabelText('Already listed: 1')).toBeTruthy();
  expect(screen.getByText("Al (a@x.ca): hasn't signed up yet")).toBeTruthy();
  expect(screen.getByText('Bo (b@x.ca): matched by hand, try again after January 1')).toBeTruthy();
});

test('the region that announces progress is there before the import and still there after it', async () => {
  const live = () => screen.container.queryAll((el) => el.props.accessibilityLiveRegion === 'polite');
  let finish!: (r: object) => void;
  mockImport.mockReturnValue(new Promise((r) => (finish = r)));
  await render(<ImportScreen />);
  const before = live();
  await paste('name,email\nAl,a@x.ca\nBo,b@x.ca');
  await press('Import 2 people');
  await press('Import');
  const region = live().find((el) => before.includes(el) && within(el).queryByText(/^Importing/));
  expect(region).toBeTruthy();
  await act(async () => finish(report({ imported: 2 })));
  expect(within(region!).getByText(`Imported 2 people for ${label}.`)).toBeTruthy();
});

test('a picked file goes into the preview', async () => {
  (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'blob:x', name: 'list.csv', file: { text: async () => 'Name,Email\nDee,d@x.ca' } }],
  });
  await render(<ImportScreen />);
  await press('Choose CSV file');
  expect(await screen.findByText('list.csv')).toBeTruthy();
  expect(screen.getByText('d@x.ca')).toBeTruthy();
});

test('goes back to More', async () => {
  await render(<ImportScreen />);
  await press('Back to More');
  expect(mockRouter.dismissTo).toHaveBeenCalledWith('/more');
});

test('a file that is not UTF-8 is refused before its broken names can be imported', async () => {
  // Excel's plain "CSV" turns into this when read as UTF-8: the é of Renée becomes U+FFFD.
  (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'blob:x', name: 'list.csv', file: { text: async () => 'Name,Email\nRen\uFFFDe,r@x.ca' } }],
  });
  await render(<ImportScreen />);
  await press('Choose CSV file');
  expect(await screen.findByText(/save it as “CSV UTF-8”/i)).toBeTruthy();
  expect(screen.queryByText('r@x.ca')).toBeNull();
  expect(screen.queryByText('list.csv')).toBeNull();
});

test('says that people on the list also have to confirm their email', async () => {
  await render(<ImportScreen />);
  expect(screen.getByText(/once they join with the same email and confirm it/)).toBeTruthy();
});
