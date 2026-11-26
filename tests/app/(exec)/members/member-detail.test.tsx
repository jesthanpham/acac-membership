import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { approvePhoto, getMembership, getUser, listPhotosWaiting, markPaid, searchMembers, setRole } from '@/data/memberships';
import { linkImport, searchImports } from '@/data/imports';
import { membershipYear } from '@/domain/membershipYear';
import MemberDetail from '../../../../app/(exec)/members/[uid]';
import Members from '../../../../app/(exec)/members/index';

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ uid: 'u1' }),
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
}));
jest.mock('@/auth/useSession', () => ({ useSession: () => ({ status: 'signed-in', uid: 'exec1', user: { role: 'exec' } }) }));
jest.mock('@/data/photos', () => ({ photoDownloadUrl: jest.fn(async (p: string) => `https://x/${p}`) }));
jest.mock('@/data/imports', () => ({ linkImport: jest.fn(async () => {}), searchImports: jest.fn(async () => []) }));
jest.mock('@/data/memberships', () => ({
  PHOTO_CHANGED: 'Photo changed, check again',
  getUser: jest.fn(),
  getMembership: jest.fn(),
  markPaid: jest.fn(async () => {}),
  approvePhoto: jest.fn(async () => {}),
  setRole: jest.fn(async () => {}),
  searchMembers: jest.fn(async () => []),
  listPhotosWaiting: jest.fn(async () => []),
}));

const year = membershipYear(new Date());
/** Tap a pay button, then Confirm. */
const pay = async (label: string) => {
  await act(async () => fireEvent.press(screen.getByText(label)));
  await act(async () => fireEvent.press(screen.getByText('Confirm')));
};
const pending = { name: 'Ann', email: 'ann@x.com', role: 'member', photoPath: null, pendingPhotoPath: 'photos/u1/1.jpg' };
beforeEach(() => {
  jest.clearAllMocks();
  (getUser as jest.Mock).mockResolvedValue(pending);
  (getMembership as jest.Mock).mockResolvedValue(null);
});

test('shows the pending photo large with both pay buttons', async () => {
  await render(<MemberDetail />);
  expect(await screen.findByText('Ann')).toBeTruthy();
  expect(screen.getByLabelText('Pending photo')).toBeTruthy();
  expect(screen.getByText('Paid · cash')).toBeTruthy();
  expect(screen.getByText('Paid · e-transfer')).toBeTruthy();
  expect(screen.getByText('Pending payment')).toBeTruthy();
});

test('Paid · cash calls markPaid then shows ACTIVE', async () => {
  await render(<MemberDetail />);
  await screen.findByText('Ann');
  (getMembership as jest.Mock).mockResolvedValue({ method: 'cash', year });
  (getUser as jest.Mock).mockResolvedValue({ ...pending, photoPath: 'photos/u1/1.jpg', pendingPhotoPath: null });
  await pay('Paid · cash');
  expect(markPaid).toHaveBeenCalledWith('u1', 'cash', 'exec1', 'photos/u1/1.jpg');
  expect(await screen.findByText('ACTIVE')).toBeTruthy();
  expect(screen.queryByText('Paid · cash')).toBeNull();
});

test('already paid replaces the buttons with the paid line', async () => {
  (getMembership as jest.Mock).mockResolvedValue({ method: 'etransfer', year });
  await render(<MemberDetail />);
  expect(await screen.findByText(`Paid for ${year.replace('-', '–')} · e-transfer`)).toBeTruthy();
  expect(screen.queryByText('Paid · cash')).toBeNull();
  expect(screen.queryByText('Paid · e-transfer')).toBeNull();
});

test('Approve photo calls approvePhoto', async () => {
  await render(<MemberDetail />);
  await screen.findByText('Ann');
  await act(async () => fireEvent.press(screen.getByText('Approve photo')));
  expect(approvePhoto).toHaveBeenCalledWith('u1', 'photos/u1/1.jpg');
});

test('Make exec asks to confirm before changing the role', async () => {
  await render(<MemberDetail />);
  await screen.findByText('Ann');
  await act(async () => fireEvent.press(screen.getByText('Make exec')));
  expect(setRole).not.toHaveBeenCalled();
  await act(async () => fireEvent.press(screen.getByText('Confirm')));
  expect(setRole).toHaveBeenCalledWith('u1', 'exec');
});

test('Photos waiting filter lists only members with pending photos', async () => {
  (listPhotosWaiting as jest.Mock).mockResolvedValue([{ uid: 'p1', name: 'Pat', email: 'pat@x.com', pendingPhotoPath: 'photos/p1/1.jpg' }]);
  await render(<Members />);
  await act(async () => fireEvent.press(screen.getByText('Photos waiting')));
  expect(await screen.findByText('Pat')).toBeTruthy();
  expect(searchMembers).not.toHaveBeenCalled();
});

test('a markPaid rejection reloads and shows the already-paid state with a message', async () => {
  await render(<MemberDetail />);
  await screen.findByText('Ann');
  (markPaid as jest.Mock).mockRejectedValueOnce(new Error('permission-denied'));
  (getMembership as jest.Mock).mockResolvedValue({ method: 'cash', year });
  await pay('Paid · cash');
  expect(await screen.findByText('Already marked paid by another exec.')).toBeTruthy();
  expect(screen.getByText('ACTIVE')).toBeTruthy();
  expect(screen.queryByText('Paid · cash')).toBeNull();
  expect(screen.queryByText('That did not work. Try again.')).toBeNull();
});

test('a failed reload after a payment error keeps the load error, not the generic one', async () => {
  await render(<MemberDetail />);
  await screen.findByText('Ann');
  (markPaid as jest.Mock).mockRejectedValueOnce(new Error('x'));
  (getUser as jest.Mock).mockRejectedValue(new Error('offline'));
  await pay('Paid · cash');
  expect(await screen.findByText('Could not load this member. Check your connection.')).toBeTruthy();
  expect(screen.queryByText('That did not work. Try again.')).toBeNull();
});

test('Link to imported member searches, confirms, links, then shows paid · imported', async () => {
  (searchImports as jest.Mock).mockResolvedValue([{ name: 'Ann Lee', email: 'ann@old.ca', year, claimedBy: null }]);
  await render(<MemberDetail />);
  await screen.findByText('Ann');
  await act(async () => fireEvent.press(screen.getByText('Link to imported member')));
  await act(async () => fireEvent.changeText(screen.getByPlaceholderText('Search imported email'), 'ann'));
  await act(async () => new Promise((r) => setTimeout(r, 300)));
  await act(async () => fireEvent.press(screen.getByText('Ann Lee · ann@old.ca')));
  expect(linkImport).not.toHaveBeenCalled();
  (getMembership as jest.Mock).mockResolvedValue({ method: 'imported', year });
  await act(async () => fireEvent.press(screen.getByText('Confirm link')));
  expect(linkImport).toHaveBeenCalledWith('ann@old.ca', 'u1', 'exec1');
  expect(await screen.findByText(`Paid for ${year.replace('-', '–')} · imported`)).toBeTruthy();
  expect(screen.queryByText('Link to imported member')).toBeNull();
});

test('a link failure shows its message', async () => {
  (searchImports as jest.Mock).mockResolvedValue([{ name: 'Ann Lee', email: 'ann@old.ca', year, claimedBy: null }]);
  (linkImport as jest.Mock).mockRejectedValueOnce(new Error('Already linked'));
  await render(<MemberDetail />);
  await screen.findByText('Ann');
  await act(async () => fireEvent.press(screen.getByText('Link to imported member')));
  await act(async () => fireEvent.changeText(screen.getByPlaceholderText('Search imported email'), 'ann'));
  await act(async () => new Promise((r) => setTimeout(r, 300)));
  await act(async () => fireEvent.press(screen.getByText('Ann Lee · ann@old.ca')));
  await act(async () => fireEvent.press(screen.getByText('Confirm link')));
  expect(await screen.findByText('Already linked')).toBeTruthy();
});

test('no link button once paid', async () => {
  (getMembership as jest.Mock).mockResolvedValue({ method: 'cash', year });
  await render(<MemberDetail />);
  await screen.findByText('Ann');
  expect(screen.queryByText('Link to imported member')).toBeNull();
});

describe('the photo changes while the exec is looking', () => {
  const swapped = { ...pending, pendingPhotoPath: 'photos/u1/2.jpg' };
  test('Approve photo: reloads the new photo and says to check again', async () => {
    await render(<MemberDetail />);
    await screen.findByText('Ann');
    (approvePhoto as jest.Mock).mockRejectedValueOnce(new Error('Photo changed, check again'));
    (getUser as jest.Mock).mockResolvedValue(swapped);
    await act(async () => fireEvent.press(screen.getByText('Approve photo')));
    expect(await screen.findByText('Their photo just changed — check it again.')).toBeTruthy();
    expect(screen.getByLabelText('Pending photo').props.source.uri).toBe('https://x/photos/u1/2.jpg');
  });
  test('Paid · cash: no payment, reloads and says to check again', async () => {
    await render(<MemberDetail />);
    await screen.findByText('Ann');
    (markPaid as jest.Mock).mockRejectedValueOnce(new Error('Photo changed, check again'));
    (getUser as jest.Mock).mockResolvedValue(swapped);
    await pay('Paid · cash');
    expect(await screen.findByText('Their photo just changed — check it again.')).toBeTruthy();
    expect(screen.getByText('Pending payment')).toBeTruthy();
    expect(screen.getByLabelText('Pending photo').props.source.uri).toBe('https://x/photos/u1/2.jpg');
  });
  test('a member with no pending photo is paid with null as the photo seen', async () => {
    (getUser as jest.Mock).mockResolvedValue({ ...pending, photoPath: 'photos/u1/0.jpg', pendingPhotoPath: null });
    await render(<MemberDetail />);
    await screen.findByText('Ann');
    await pay('Paid · e-transfer');
    expect(markPaid).toHaveBeenCalledWith('u1', 'etransfer', 'exec1', null);
  });
});

describe('payments ask to confirm first', () => {
  test.each([
    ['Paid · cash', 'Mark Ann paid by cash?'],
    ['Paid · e-transfer', 'Mark Ann paid by e-transfer?'],
  ])('%s asks "%s" and does nothing until Confirm', async (label, question) => {
    await render(<MemberDetail />);
    await screen.findByText('Ann');
    await act(async () => fireEvent.press(screen.getByText(label)));
    expect(screen.getByText(question)).toBeTruthy();
    expect(markPaid).not.toHaveBeenCalled();
  });
  test('Cancel closes the question without paying', async () => {
    await render(<MemberDetail />);
    await screen.findByText('Ann');
    await act(async () => fireEvent.press(screen.getByText('Paid · cash')));
    await act(async () => fireEvent.press(screen.getByText('Cancel')));
    expect(screen.queryByText('Mark Ann paid by cash?')).toBeNull();
    expect(screen.getByText('Paid · cash')).toBeTruthy();
    expect(markPaid).not.toHaveBeenCalled();
  });
});
