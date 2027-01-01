import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { findListEntry, linkImport, searchImports } from '@/data/imports';
import { approvePhoto, getMembership, getUser, isEmailConfirmed, markPaid, setRole, voidMembership } from '@/data/memberships';
import { photoObjectUrl, rejectPhoto } from '@/data/photos';
import { SaveTimeoutError } from '@/data/saving';
import { formatYear, membershipYear } from '@/domain/membershipYear';
import { NO_SERVER_TIME } from '@/domain/serverClock';
import { resetPhotos } from '@/ui/usePhotoUrl';
import MemberDetail from '../../../../app/(exec)/members/[uid]';

const mockRouter = { dismissTo: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn() };
let mockParams: object;
let mockSession: object;
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockParams,
  useRouter: () => mockRouter,
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
}));
jest.mock('@/firebase', () => ({ db: {} }));
jest.mock('@/auth/useSession', () => ({ useSession: () => mockSession }));
jest.mock('@/data/photos', () => ({ photoObjectUrl: jest.fn(), rejectPhoto: jest.fn() }));
jest.mock('@/data/imports', () => ({ findListEntry: jest.fn(), linkImport: jest.fn(), searchImports: jest.fn() }));
jest.mock('@/data/memberships', () => ({
  PHOTO_CHANGED: 'Photo changed, check again',
  NAME_CHANGED: 'Name changed, check again',
  ALREADY_PAID: 'Already paid for this year',
  PAYMENT_CHANGED: 'Payment changed, check again',
  getUser: jest.fn(),
  getMembership: jest.fn(),
  markPaid: jest.fn(),
  voidMembership: jest.fn(),
  approvePhoto: jest.fn(),
  setRole: jest.fn(),
  isEmailConfirmed: jest.fn(),
}));

// A photo that leaves the screen is kept for a while on a real timer; the last test's would outlive the file.
afterAll(resetPhotos);

const year = membershipYear(new Date());
const label = formatYear(year);
const at = (iso: string) => ({ toDate: () => new Date(iso) });
const OLD = 'photos/u1/0.jpg';
const NEW = 'photos/u1/1.jpg';
const NEWER = 'photos/u1/2.jpg';
const ann = { name: 'Ann Lee', email: 'ann@x.com', role: 'member', photoPath: OLD, pendingPhotoPath: null as string | null };
const waiting = { ...ann, pendingPhotoPath: NEW };
const payment = { uid: 'u1', year, method: 'cash', markedBy: 'exec1', markedByName: 'Exec One', paidAt: at('2026-10-05T18:30:00Z'), voidedAt: null, voidedBy: null };
const user = getUser as jest.Mock;
const membership = getMembership as jest.Mock;

const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => fireEvent.press(button(name));
/** The sheet's button comes after the one on the page with the same name. */
const confirm = (name: string) => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!);
const pay = async (how = 'cash') => {
  await press(`Mark paid: ${how}`);
  await press('Mark paid');
};
const uriOf = (photo: string) => screen.getByLabelText(photo).props.source.uri;
const signInAs = (role: string, uid = 'exec1') => (mockSession = { status: 'signed-in', uid, user: { name: 'Exec One', role } });

beforeEach(() => {
  jest.resetAllMocks();
  resetPhotos();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  (photoObjectUrl as jest.Mock).mockImplementation(async (p: string) => `blob:${p}`);
  mockParams = { uid: 'u1' };
  signInAs('exec');
  user.mockResolvedValue(ann);
  membership.mockResolvedValue(null);
  (findListEntry as jest.Mock).mockResolvedValue(null);
  (isEmailConfirmed as jest.Mock).mockResolvedValue(true);
});

describe('the page', () => {
  test('shows who it is and that they have not paid', async () => {
    await render(<MemberDetail />);
    expect(screen.getByText('Ann Lee')).toBeTruthy();
    expect(screen.getByText('ann@x.com')).toBeTruthy();
    expect(screen.getByText('Not paid yet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve photo' })).toBeNull();
  });
  test('shows the member number, or that there is none yet', async () => {
    user.mockResolvedValue({ ...ann, memberNo: 142 });
    const view = await render(<MemberDetail />);
    expect(screen.getByText('Member no. 0142')).toBeTruthy();
    await view.unmount();
    user.mockResolvedValue({ ...ann, memberNo: null });
    await render(<MemberDetail />);
    expect(screen.getByText('Member no. None yet')).toBeTruthy();
  });
  test('from the list it goes back to the list', async () => {
    await render(<MemberDetail />);
    await press('Back to members');
    expect(mockRouter.dismissTo).toHaveBeenCalledWith('/members');
  });
  test('from the scanner it says so and goes back to it, reloaded page included', async () => {
    mockParams = { uid: 'u1', from: 'scan' };
    mockRouter.canGoBack.mockReturnValueOnce(true).mockReturnValueOnce(false);
    await render(<MemberDetail />);
    await press('Back to scan');
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    await press('Back to scan');
    expect(mockRouter.replace).toHaveBeenCalledWith('/scan-member');
  });
  test('a failed load can be tried again', async () => {
    user.mockRejectedValueOnce(new Error('offline'));
    await render(<MemberDetail />);
    expect(screen.getByText("Couldn't load this member")).toBeTruthy();
    await press('Retry');
    expect(screen.getByText('Ann Lee')).toBeTruthy();
  });
  test('says when there is no such member', async () => {
    user.mockResolvedValue(null);
    await render(<MemberDetail />);
    expect(screen.getByText('Member not found')).toBeTruthy();
  });
});

describe('photos', () => {
  beforeEach(() => user.mockResolvedValue(waiting));

  test('shows the current and the new photo side by side', async () => {
    await render(<MemberDetail />);
    expect(uriOf('Current photo of Ann Lee')).toBe(`blob:${OLD}`);
    expect(uriOf('New photo of Ann Lee')).toBe(`blob:${NEW}`);
  });
  test('approves the photo on screen', async () => {
    await render(<MemberDetail />);
    user.mockResolvedValue({ ...ann, photoPath: NEW });
    await press('Approve photo');
    expect(approvePhoto).toHaveBeenCalledWith('u1', NEW, 'Ann Lee');
    expect(screen.getByText('Photo approved. It is on their card now.')).toBeTruthy();
    expect(uriOf('Photo of Ann Lee')).toBe(`blob:${NEW}`);
  });
  test('rejects after asking, and the current photo stays', async () => {
    await render(<MemberDetail />);
    await press('Reject photo');
    expect(rejectPhoto).not.toHaveBeenCalled();
    user.mockResolvedValue(ann);
    await confirm('Reject photo');
    expect(rejectPhoto).toHaveBeenCalledWith('u1', NEW);
    expect(screen.getByText('Photo rejected. Ask Ann to send a new one.')).toBeTruthy();
    expect(uriOf('Photo of Ann Lee')).toBe(`blob:${OLD}`);
  });
  test('a photo that did not load cannot be approved until it does', async () => {
    (photoObjectUrl as jest.Mock).mockImplementation(async (p: string) => {
      if (p === NEW) throw new Error('offline');
      return `blob:${p}`;
    });
    await render(<MemberDetail />);
    expect(button('Approve photo')).toBeDisabled();
    expect(button('Reject photo')).toBeEnabled();
    (photoObjectUrl as jest.Mock).mockImplementation(async (p: string) => `blob:${p}`);
    await press('Load photo again');
    expect(button('Approve photo')).toBeEnabled();
  });
  test('a file the browser cannot draw counts as not loaded, and is read again on request', async () => {
    await render(<MemberDetail />);
    await fireEvent(screen.getByLabelText('New photo of Ann Lee'), 'error');
    expect(button('Approve photo')).toBeDisabled();
    (photoObjectUrl as jest.Mock).mockClear();
    await press('Load photo again');
    expect(photoObjectUrl).toHaveBeenCalledWith(NEW);
    expect(button('Approve photo')).toBeEnabled();
  });
  test('if they send another one meanwhile, shows it and asks to check again', async () => {
    await render(<MemberDetail />);
    (approvePhoto as jest.Mock).mockRejectedValueOnce(new Error('Photo changed, check again'));
    user.mockResolvedValue({ ...ann, pendingPhotoPath: NEWER });
    await press('Approve photo');
    expect(screen.getByText('Ann just sent a different photo. Check this one instead.')).toBeTruthy();
    expect(uriOf('New photo of Ann Lee')).toBe(`blob:${NEWER}`);
  });
  test('an exec cannot approve their own', async () => {
    signInAs('exec', 'u1');
    await render(<MemberDetail />);
    expect(screen.getByText("You can't approve your own photo. Ask another exec.")).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve photo' })).toBeNull();
    expect(button('Mark paid: cash')).toBeDisabled();
  });
});

describe('payments', () => {
  test('asks first, and Cancel saves nothing', async () => {
    await render(<MemberDetail />);
    await press('Mark paid: e\u2011transfer');
    expect(screen.getByText('Mark Ann Lee paid: e\u2011transfer?')).toBeTruthy();
    await press('Cancel');
    expect(screen.queryByText('Mark Ann Lee paid: e\u2011transfer?')).toBeNull();
    expect(markPaid).not.toHaveBeenCalled();
  });
  test('says that it also approves the waiting photo, and shows that photo', async () => {
    user.mockResolvedValue(waiting);
    await render(<MemberDetail />);
    await press('Mark paid: cash');
    expect(screen.getByText(/It also approves the new photo below/)).toBeTruthy();
    expect(uriOf('Photo this approves for Ann Lee')).toBe(`blob:${NEW}`);
  });
  test("records it under the exec's name and turns the member active", async () => {
    user.mockResolvedValue(waiting);
    await render(<MemberDetail />);
    membership.mockResolvedValue(payment);
    await pay();
    expect(markPaid).toHaveBeenCalledWith('u1', 'cash', 'exec1', NEW, 'Exec One', { approvePhoto: true, expectedName: 'Ann Lee' });
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.getByText('Paid: cash')).toBeTruthy();
    expect(screen.getByText('Recorded by Exec One on Mon, Oct 5, 2026')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mark paid: cash' })).toBeNull();
  });
  test('a waiting photo that will not load does not block the payment, and stays waiting', async () => {
    user.mockResolvedValue(waiting);
    (photoObjectUrl as jest.Mock).mockImplementation(async (p: string) => {
      if (p === NEW) throw new Error('offline');
      return `blob:${p}`;
    });
    await render(<MemberDetail />);
    await press('Mark paid: cash');
    expect(screen.getByText(/Their new photo is not approved and stays waiting/)).toBeTruthy();
    await press('Mark paid without approving the photo');
    expect(markPaid).toHaveBeenCalledWith('u1', 'cash', 'exec1', NEW, 'Exec One', { approvePhoto: false, expectedName: 'Ann Lee' });
  });
  test('a waiting photo that is slow to load holds the payment for a few seconds only', async () => {
    jest.useFakeTimers();
    try {
      user.mockResolvedValue(waiting);
      (photoObjectUrl as jest.Mock).mockImplementation((p: string) => (p === NEW ? new Promise(() => {}) : Promise.resolve(`blob:${p}`)));
      await render(<MemberDetail />);
      expect(button('Mark paid: cash')).toBeDisabled();
      await act(async () => jest.advanceTimersByTime(4000));
      expect(screen.getByText(/^Their new photo is still loading/)).toBeTruthy();
      await press('Mark paid: cash');
      await press('Mark paid without approving the photo');
      expect(markPaid).toHaveBeenCalledWith('u1', 'cash', 'exec1', NEW, 'Exec One', { approvePhoto: false, expectedName: 'Ann Lee' });
    } finally {
      jest.useRealTimers();
    }
  });
  test('someone on the paid list who has not confirmed their email is flagged, so they are not charged twice', async () => {
    (findListEntry as jest.Mock).mockResolvedValue({ name: 'Ann Lee', email: 'ann@x.com', year, claimedBy: null });
    await render(<MemberDetail />);
    expect(findListEntry).toHaveBeenCalledWith('ann@x.com', year);
    expect(screen.getByText(new RegExp(`^ann@x.com is on the ${label} paid list`))).toBeTruthy();
    // And again in the question, for an exec who tapped before the warning arrived.
    await press('Mark paid: cash');
    expect(screen.getByText(/^ann@x.com is on the paid list, so they may have paid already\. This records a cash payment/)).toBeTruthy();
  });
  describe('what the paid-list warning says about their email', () => {
    const listed = { name: 'Ann Lee', email: 'ann@x.com', year, claimedBy: null };
    const PAID_ALREADY = /they have already paid\. Don't take payment again/;
    beforeEach(() => (findListEntry as jest.Mock).mockResolvedValue(listed));

    test('confirmed: they have already paid', async () => {
      await render(<MemberDetail />);
      expect(isEmailConfirmed).toHaveBeenCalledWith('u1');
      expect(screen.getByText(PAID_ALREADY)).toBeTruthy();
      expect(screen.queryByText(/may not be theirs/)).toBeNull();
    });
    test('not confirmed: the email is listed but may not be theirs', async () => {
      (isEmailConfirmed as jest.Mock).mockResolvedValue(false);
      await render(<MemberDetail />);
      expect(screen.getByText(new RegExp(`^Email not confirmed\\. ann@x.com is on the ${label} paid list, but it may not be theirs\\.`))).toBeTruthy();
      expect(screen.queryByText(PAID_ALREADY)).toBeNull();
      await press('Mark paid: cash');
      expect(screen.getByText(/^Email not confirmed: ann@x.com is on the paid list but may not be theirs\. Check their ID before you take money\. This records/)).toBeTruthy();
      expect(screen.queryByText(/may have paid already/)).toBeNull();
    });
    test.each([
      ['still loading', () => new Promise(() => {})],
      ['failed', () => Promise.reject(new Error('offline'))],
    ])('%s: it could not be checked, and is not treated as confirmed', async (_n, answer) => {
      (isEmailConfirmed as jest.Mock).mockImplementation(answer);
      await render(<MemberDetail />);
      expect(screen.getByText(/^Couldn't check yet whether their email is confirmed\. ann@x.com is on .*may not be theirs\./)).toBeTruthy();
      expect(screen.queryByText(PAID_ALREADY)).toBeNull();
      await press('Mark paid: cash');
      expect(screen.getByText(/^Couldn't check yet whether their email is confirmed: .*Check their ID before you take money\./)).toBeTruthy();
    });
    test('a check that hangs ends as not checked, and a late answer is not used', async () => {
      jest.useFakeTimers();
      try {
        let answer!: (v: boolean) => void;
        (isEmailConfirmed as jest.Mock).mockReturnValue(new Promise<boolean>((r) => (answer = r)));
        await render(<MemberDetail />);
        await act(async () => jest.advanceTimersByTimeAsync(15_000));
        await act(async () => answer(true));
        expect(screen.getByText(/^Couldn't check yet/)).toBeTruthy();
        expect(screen.queryByText(PAID_ALREADY)).toBeNull();
      } finally {
        jest.useRealTimers();
      }
    });
    test('an answer about the previous member is not shown for the next one', async () => {
      let first!: (v: boolean) => void;
      (isEmailConfirmed as jest.Mock).mockReturnValueOnce(new Promise<boolean>((r) => (first = r))).mockReturnValue(new Promise(() => {}));
      const view = await render(<MemberDetail />);
      mockParams = { uid: 'u2' };
      await view.rerender(<MemberDetail />);
      await act(async () => first(true));
      expect(isEmailConfirmed).toHaveBeenLastCalledWith('u2');
      expect(screen.getByText(/^Couldn't check yet/)).toBeTruthy();
      expect(screen.queryByText(PAID_ALREADY)).toBeNull();
    });
    test('is asked again when the member is reloaded, and the old answer is not kept meanwhile', async () => {
      (markPaid as jest.Mock).mockRejectedValueOnce(new Error('offline'));
      await render(<MemberDetail />);
      expect(screen.getByText(PAID_ALREADY)).toBeTruthy();
      user.mockResolvedValue({ ...ann });
      (isEmailConfirmed as jest.Mock).mockReturnValue(new Promise(() => {}));
      await press('Mark paid: cash');
      await confirm('Mark paid');
      expect(isEmailConfirmed).toHaveBeenCalledTimes(2);
      expect(screen.getByText(/^Couldn't check yet whether their email is confirmed\. ann@x.com/)).toBeTruthy();
      expect(screen.queryByText(PAID_ALREADY)).toBeNull();
    });
  });
  test('after an undo there is no paid-list warning, though undoing frees their entry', async () => {
    membership.mockResolvedValue({ ...payment, method: 'imported', voidedAt: at('2026-10-06T18:30:00Z'), voidedBy: 'exec1' });
    (findListEntry as jest.Mock).mockResolvedValue({ name: 'Ann Lee', email: 'ann@x.com', year, claimedBy: null });
    await render(<MemberDetail />);
    expect(screen.getByText(/^An earlier payment was undone/)).toBeTruthy();
    expect(screen.queryByText(/paid list, so they have already paid/)).toBeNull();
  });
  test('after a cash payment taken by mistake is undone, the paid-list warning is back, and points at matching', async () => {
    membership.mockResolvedValue({ ...payment, voidedAt: at('2026-10-06T18:30:00Z'), voidedBy: 'exec1' });
    (findListEntry as jest.Mock).mockResolvedValue({ name: 'Ann Lee', email: 'ann@x.com', year, claimedBy: null });
    await render(<MemberDetail />);
    expect(screen.getByText(new RegExp(`^ann@x.com is on the ${label} paid list.*Use Match to paid list\\.$`))).toBeTruthy();
    // Confirming their email no longer turns the card on: the server leaves an undone payment to an exec.
    expect(screen.queryByText(/once they confirm their email/)).toBeNull();
  });
  test('the paid list is not asked about someone who has paid', async () => {
    membership.mockResolvedValue(payment);
    await render(<MemberDetail />);
    expect(findListEntry).not.toHaveBeenCalled();
  });
  test('a name that changed stops the payment and shows the new name', async () => {
    (markPaid as jest.Mock).mockRejectedValueOnce(new Error('Name changed, check again'));
    await render(<MemberDetail />);
    user.mockResolvedValue({ ...ann, name: 'Zed Lee' });
    await pay();
    expect(screen.getByText(/^Nothing was saved: they just changed their name/)).toBeTruthy();
    expect(screen.getByText('Zed Lee')).toBeTruthy();
  });
  test('says so when the date could not be checked', async () => {
    (markPaid as jest.Mock).mockRejectedValueOnce(new Error(NO_SERVER_TIME));
    await render(<MemberDetail />);
    await pay();
    expect(screen.getByText(NO_SERVER_TIME)).toBeTruthy();
  });
  test('tapping twice records one payment', async () => {
    let finish!: () => void;
    (markPaid as jest.Mock).mockReturnValue(new Promise<void>((r) => (finish = r)));
    await render(<MemberDetail />);
    await pay();
    await press('Mark paid');
    expect(markPaid).toHaveBeenCalledTimes(1);
    await act(async () => finish());
  });
  test('a failed save keeps the question open and says what failed', async () => {
    (markPaid as jest.Mock).mockRejectedValueOnce(new Error('x'));
    await render(<MemberDetail />);
    await pay();
    expect(screen.getByText("Couldn't save the payment. Try again.")).toBeTruthy();
    membership.mockResolvedValue(payment);
    await press('Mark paid');
    expect(screen.getByText('Active')).toBeTruthy();
  });
  test('a timeout that did go through counts as saved', async () => {
    (markPaid as jest.Mock).mockRejectedValueOnce(new SaveTimeoutError(true));
    await render(<MemberDetail />);
    membership.mockResolvedValue(payment);
    await pay();
    expect(screen.getByText('Marked paid: cash.')).toBeTruthy();
    expect(screen.getByText('Active')).toBeTruthy();
  });
  test('a timeout that did not go through blames the connection', async () => {
    (markPaid as jest.Mock).mockRejectedValueOnce(new SaveTimeoutError(true));
    await render(<MemberDetail />);
    await pay();
    expect(screen.getByText("Couldn't save the payment. Check your connection and try again.")).toBeTruthy();
  });
  test('a timeout nobody can check says so', async () => {
    (markPaid as jest.Mock).mockRejectedValueOnce(new SaveTimeoutError(true));
    await render(<MemberDetail />);
    user.mockRejectedValue(new Error('offline'));
    await pay();
    expect(screen.getByText(/we can't tell if that was saved/)).toBeTruthy();
  });
  test('another exec got there first', async () => {
    (markPaid as jest.Mock).mockRejectedValueOnce(new Error('Already paid for this year'));
    await render(<MemberDetail />);
    membership.mockResolvedValue({ ...payment, markedByName: 'Exec Two' });
    await pay();
    expect(screen.getByText('Ann Lee is already marked paid.')).toBeTruthy();
    expect(screen.getByText(/^Recorded by Exec Two/)).toBeTruthy();
  });
  test('a photo that changed stops the payment', async () => {
    user.mockResolvedValue(waiting);
    (markPaid as jest.Mock).mockRejectedValueOnce(new Error('Photo changed, check again'));
    await render(<MemberDetail />);
    user.mockResolvedValue({ ...ann, pendingPhotoPath: NEWER });
    await pay();
    expect(screen.getByText(/^Nothing was saved: they just sent a different photo/)).toBeTruthy();
    expect(screen.getByText('Not paid yet')).toBeTruthy();
    expect(uriOf('New photo of Ann Lee')).toBe(`blob:${NEWER}`);
  });
});

describe('undoing a payment', () => {
  const undone = { ...payment, voidedAt: at('2026-10-06T18:30:00Z'), voidedBy: 'exec1' };
  test('asks first, then the member is not paid', async () => {
    membership.mockResolvedValue(payment);
    await render(<MemberDetail />);
    await press('Undo payment');
    expect(screen.getByText("Undo Ann Lee's payment?")).toBeTruthy();
    expect(voidMembership).not.toHaveBeenCalled();
    membership.mockResolvedValue(undone);
    await confirm('Undo payment');
    expect(voidMembership).toHaveBeenCalledWith('u1', year, 'exec1', payment.paidAt);
    expect(screen.getByText('Not paid yet')).toBeTruthy();
    expect(screen.getByText('An earlier payment was undone on Tue, Oct 6, 2026.')).toBeTruthy();
    expect(button('Mark paid: cash')).toBeEnabled();
  });
  test("someone else's payment: an exec is told who can undo it, and an owner can", async () => {
    membership.mockResolvedValue({ ...payment, markedBy: 'exec2' });
    const view = await render(<MemberDetail />);
    expect(screen.queryByRole('button', { name: 'Undo payment' })).toBeNull();
    expect(screen.getByText('To undo this payment, ask an owner or the exec who recorded it.')).toBeTruthy();
    await view.unmount();
    signInAs('owner');
    await render(<MemberDetail />);
    expect(button('Undo payment')).toBeEnabled();
  });
  test('a failure keeps the payment and says so', async () => {
    membership.mockResolvedValue(payment);
    (voidMembership as jest.Mock).mockRejectedValueOnce(new Error('x'));
    await render(<MemberDetail />);
    await press('Undo payment');
    await confirm('Undo payment');
    expect(screen.getByText("Couldn't undo the payment. Try again.")).toBeTruthy();
    expect(screen.getByText('Active')).toBeTruthy();
  });

  test('the save went through but the page will not reload: the sheet closes and the page says it may be out of date', async () => {
    jest.useFakeTimers();
    try {
      membership.mockResolvedValue(payment);
      await render(<MemberDetail />);
      await press('Undo payment');
      user.mockReturnValue(new Promise(() => {}));
      await confirm('Undo payment');
      expect(screen.getByText("Undo Ann Lee's payment?")).toBeTruthy();
      await act(async () => jest.advanceTimersByTimeAsync(15_000));
      expect(screen.queryByText("Undo Ann Lee's payment?")).toBeNull();
      expect(screen.getByText("Couldn't refresh. This page may be out of date.")).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });
  test('another exec replaced the payment since the page loaded: nothing is undone and the new one shows', async () => {
    membership.mockResolvedValue(payment);
    await render(<MemberDetail />);
    await press('Undo payment');
    (voidMembership as jest.Mock).mockRejectedValueOnce(new Error('Payment changed, check again'));
    membership.mockResolvedValue({ ...payment, method: 'etransfer', markedByName: 'Exec Two', paidAt: at('2026-10-07T12:00:00Z') });
    await confirm('Undo payment');
    expect(screen.getByText(/^Nothing was undone: another exec just changed this payment/)).toBeTruthy();
    expect(screen.queryByText("Undo Ann Lee's payment?")).toBeNull();
    expect(screen.getByText(/Recorded by Exec Two/)).toBeTruthy();
  });
});

describe('matching to the paid list', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const type = async (q: string) => {
    await fireEvent.changeText(screen.getByLabelText('Find them on the paid list'), q);
    await act(async () => jest.advanceTimersByTime(300));
  };
  const find = async (q: string) => {
    await render(<MemberDetail />);
    await press('Match to paid list');
    await type(q);
  };
  const entry = { name: 'Annie Lee', email: 'ann@old.ca', year, claimedBy: null };
  const tick = (name: string) => fireEvent.press(screen.getByRole('checkbox', { name: `I checked their ID and it says ${name}` }));

  test('searches, asks, then shows them as paid', async () => {
    (searchImports as jest.Mock).mockResolvedValue([entry]);
    await find('annie');
    expect(searchImports).toHaveBeenCalledWith('annie', year);
    await fireEvent.press(screen.getByText('ann@old.ca'));
    expect(screen.getByText('Match Ann Lee to Annie Lee?')).toBeTruthy();
    expect(linkImport).not.toHaveBeenCalled();
    membership.mockResolvedValue({ ...payment, method: 'imported' });
    await tick('Annie Lee');
    await press('Match');
    expect(linkImport).toHaveBeenCalledWith('ann@old.ca', 'u1', 'exec1', 'Exec One', { idCheckedName: 'Annie Lee' });
    expect(screen.getByText('Paid: imported list')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Match to paid list' })).toBeNull();
  });
  test('says when nobody fits, and when the search failed', async () => {
    (searchImports as jest.Mock).mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('offline'));
    await find('zed');
    expect(screen.getByText(`Nobody free on the ${label} list matches “zed”.`)).toBeTruthy();
    await type('zeda');
    expect(screen.getByText("Couldn't search the paid list. Check your connection.")).toBeTruthy();
  });
  test('an entry that was taken meanwhile', async () => {
    (searchImports as jest.Mock).mockResolvedValue([entry]);
    (linkImport as jest.Mock).mockRejectedValueOnce(new Error('Already linked'));
    await find('annie');
    await fireEvent.press(screen.getByText('ann@old.ca'));
    await tick('Annie Lee');
    await press('Match');
    expect(screen.getByText('That entry is already matched to someone else.')).toBeTruthy();
  });

  const idBox = (name: string) => screen.getByRole('checkbox', { name: `I checked their ID and it says ${name}` });
  const pickFirst = async (row = entry) => {
    (searchImports as jest.Mock).mockResolvedValue([row]);
    await find('lee');
    await fireEvent.press(screen.getAllByText(row.email).at(-1)!); // the header can show the same one
  };
  test('cannot match until the ID check is ticked, with the name on the list', async () => {
    await pickFirst();
    expect(idBox('Annie Lee')).not.toBeChecked();
    expect(button('Match')).toBeDisabled();
    await press('Match');
    expect(linkImport).not.toHaveBeenCalled();
    await tick('Annie Lee');
    expect(idBox('Annie Lee')).toBeChecked();
    expect(button('Match')).toBeEnabled();
    await tick('Annie Lee');
    expect(button('Match')).toBeDisabled();
  });
  test('the tick is cleared for each new pick', async () => {
    await pickFirst();
    await tick('Annie Lee');
    await press('Cancel');
    await fireEvent.press(screen.getByText('ann@old.ca'));
    expect(idBox('Annie Lee')).not.toBeChecked();
    expect(button('Match')).toBeDisabled();
  });
  test('points out names that differ, showing both, and still allows it', async () => {
    await pickFirst();
    expect(screen.getByText('Names differ. Account: Ann Lee. Paid list: Annie Lee.')).toBeTruthy();
    await tick('Annie Lee');
    expect(button('Match')).toBeEnabled();
  });
  test('says nothing about names that only differ in case or spacing', async () => {
    await pickFirst({ ...entry, name: ' ann  LEE ' });
    expect(screen.queryByText(/^Names differ/)).toBeNull();
  });
  test('an entry with no name cannot be matched', async () => {
    await pickFirst({ ...entry, name: '  ' });
    expect(screen.queryByRole('checkbox', { name: /checked their ID/ })).toBeNull();
    expect(screen.getByText(/^This entry has no name/)).toBeTruthy();
    expect(button('Match')).toBeDisabled();
  });
  test('says to check again when the name on the entry changed', async () => {
    (linkImport as jest.Mock).mockRejectedValueOnce(new Error('List entry changed, check again'));
    await pickFirst();
    await tick('Annie Lee');
    await press('Match');
    expect(screen.getByText(/^Nothing was saved: that list entry just changed/)).toBeTruthy();
    expect(screen.queryByText('Match Ann Lee to Annie Lee?')).toBeNull();
  });
  test.each([
    ['confirmed, same email', true, 'ann@x.com', 'Email confirmed.'],
    ['confirmed, different email', true, 'ann@old.ca', "Their account email is confirmed, but that doesn't show this entry is theirs."],
    ['unconfirmed', false, 'ann@old.ca', 'Email not confirmed.'],
    ['failed', new Error('offline'), 'ann@old.ca', "Couldn't check yet whether their email is confirmed."],
  ])('the question shows the email status: %s', async (_n, answer, email, line) => {
    (isEmailConfirmed as jest.Mock).mockImplementation(async () => {
      if (answer instanceof Error) throw answer;
      return answer;
    });
    await pickFirst({ ...entry, email });
    expect(screen.getByText(line)).toBeTruthy();
    expect(button('Match')).toBeDisabled(); // every match needs the ID check
  });
});

describe('roles', () => {
  test('an owner can make a member an exec, after asking', async () => {
    signInAs('owner');
    await render(<MemberDetail />);
    await press('Make exec');
    expect(setRole).not.toHaveBeenCalled();
    user.mockResolvedValue({ ...ann, role: 'exec' });
    await confirm('Make exec');
    expect(setRole).toHaveBeenCalledWith('u1', 'exec');
    expect(screen.getByText('Exec')).toBeTruthy();
    expect(button('Remove exec')).toBeTruthy();
  });
  test.each(['member', 'exec'])('an exec cannot change the role of a %s', async (role) => {
    user.mockResolvedValue({ ...ann, role });
    await render(<MemberDetail />);
    expect(button('Mark paid: cash')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /(Make|Remove) exec$/ })).toBeNull();
  });
  test('an owner can remove an exec', async () => {
    signInAs('owner');
    user.mockResolvedValue({ ...ann, role: 'exec' });
    await render(<MemberDetail />);
    await press('Remove exec');
    user.mockResolvedValue(ann);
    await confirm('Remove exec');
    expect(setRole).toHaveBeenCalledWith('u1', 'member');
    expect(button('Make exec')).toBeTruthy();
  });
  test.each([
    ['an owner', 'owner', 'exec1'],
    ['yourself', 'exec', 'u1'],
  ])('nobody can change the role of %s', async (_n, role, me) => {
    signInAs('owner', me);
    user.mockResolvedValue({ ...ann, role });
    await render(<MemberDetail />);
    expect(screen.queryByRole('button', { name: /exec$/ })).toBeNull();
  });
});
