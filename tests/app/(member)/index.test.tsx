import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { isEmailVerified, refreshEmailVerified, resendVerificationEmail } from '@/auth/emailVerification';
import { signOutNow, useSession } from '@/auth/useSession';
import { installFakeStorage } from '@/card/__tests__/fakeStorage';
import { CLAIM_RETRY_MS, claimedFor, claiming } from '@/card/claimState';
import { claimImport } from '@/data/memberships';
import { photoDataUrl } from '@/data/photos';
import { formatYear, membershipYear, shiftYear } from '@/domain/membershipYear';
import { fakeMemberships } from '@/member/__tests__/fakeMemberships';
import { CHECKING_MS, NO_ANSWER_MS, PHOTO_RETRY_MS } from '@/member/useCardData';
import MemberHome from '../../../app/(member)/index';

jest.mock('@/auth/useSession', () => ({ useSession: jest.fn(), signOutNow: jest.fn(async () => {}) }));
const mockResumeCbs = new Set<{ current: () => void }>();
jest.mock('@/ui/useOnResume', () => {
  const { useEffect, useRef } = jest.requireActual('react');
  return {
    useOnResume: (cb: () => void) => {
      const latest = useRef(cb);
      useEffect(() => {
        latest.current = cb;
      });
      useEffect(() => {
        mockResumeCbs.add(latest);
        return () => void mockResumeCbs.delete(latest);
      }, []);
    },
  };
});
jest.mock('@/auth/emailVerification', () => ({
  isEmailVerified: jest.fn(),
  refreshEmailVerified: jest.fn(),
  resendVerificationEmail: jest.fn(async () => {}),
}));
jest.mock('@/data/memberships', () => ({
  fetchServerTime: jest.fn(async () => Date.now()),
  claimImport: jest.fn(),
  useMyMemberships: () => jest.requireActual('@/member/__tests__/fakeMemberships').fakeMemberships.useMyMemberships(),
}));
jest.mock('@/data/photos', () => ({ photoDataUrl: jest.fn() }));
jest.mock('react-native-qrcode-svg', () => ({ __esModule: true, default: () => null }));

const DAY = 24 * 60 * 60_000;
const user = { name: 'Ann', email: 'ann@x.ca', role: 'member', photoPath: 'photos/u1/1.jpg', pendingPhotoPath: null as string | null };
const thisYear = membershipYear(new Date());
const PAID = [{ year: thisYear }];

const signedIn = (o: object = {}) => (useSession as jest.Mock).mockReturnValue({ status: 'signed-in', uid: 'u1', user: { ...user, ...o } });
const saveCard = (o: object = {}) =>
  localStorage.setItem(
    'acac.card.v1',
    JSON.stringify({ name: 'Ann', status: 'active', year: thisYear, photoPath: 'photos/u1/1.jpg', photoDataUrl: 'data:image/jpeg;base64,SNAP', qrValue: 'acac:m:u1', offsetMs: 0, savedAt: Date.now(), ...o }),
  );
const savedCard = () => JSON.parse(localStorage.getItem('acac.card.v1') as string);
const push = (rows: { year: string }[], fromCache = false) => act(async () => fakeMemberships.push(rows, fromCache));
const resume = () => act(async () => mockResumeCbs.forEach((cb) => cb.current()));
const advance = (ms: number) => act(async () => void jest.advanceTimersByTime(ms));
const press = (name: string) => act(async () => void fireEvent.press(screen.getByRole('button', { name })));

beforeEach(() => {
  jest.useFakeTimers();
  installFakeStorage();
  claimedFor.clear();
  claiming.clear();
  fakeMemberships.reset();
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  signedIn();
  (isEmailVerified as jest.Mock).mockReturnValue(true);
  (refreshEmailVerified as jest.Mock).mockResolvedValue(false);
  (claimImport as jest.Mock).mockResolvedValue({ claimed: false, reason: 'not-on-list' });
  (photoDataUrl as jest.Mock).mockResolvedValue('data:image/jpeg;base64,NEW');
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('with nothing saved', () => {
  const cantLoad = () => screen.queryByText("Can't load your card.");

  test('a slow connection shows a placeholder, not an error', async () => {
    await render(<MemberHome />);
    await advance(10_000);
    expect(screen.getByLabelText('Loading your card')).toBeTruthy();
    expect(cantLoad()).toBeNull();
    await push(PAID);
    expect(screen.getByText('Active')).toBeTruthy();
  });

  test('a failed read says so, and Retry starts again', async () => {
    await render(<MemberHome />);
    await act(async () => fakeMemberships.fail());
    expect(cantLoad()).toBeTruthy();
    expect(screen.getByText('Check your connection.')).toBeTruthy();
    fakeMemberships.reset();
    await press('Retry');
    expect(cantLoad()).toBeNull();
    expect(screen.getByLabelText('Loading your card')).toBeTruthy();
  });

  test('no answer at all ends in the same message, and a late answer still shows the card', async () => {
    await render(<MemberHome />);
    await advance(NO_ANSWER_MS);
    expect(cantLoad()).toBeTruthy();
    await push(PAID);
    expect(cantLoad()).toBeNull();
    expect(screen.getByText('Active')).toBeTruthy();
  });
});

describe('the member number', () => {
  test('is on the card, and saved with it for next time', async () => {
    signedIn({ memberNo: 142 });
    await render(<MemberHome />);
    await push(PAID);
    expect(screen.getByText('0142')).toBeTruthy();
    expect(savedCard().memberNo).toBe(142);
  });

  test('comes from the saved card until the server answers', async () => {
    (useSession as jest.Mock).mockReturnValue({ status: 'loading', uid: 'u1', user: null });
    saveCard({ memberNo: 7 });
    await render(<MemberHome />);
    expect(screen.getByText('0007')).toBeTruthy();
  });
});

test('an expired card is about the last year they paid for, not the one going on now', async () => {
  const last = shiftYear(thisYear, -1);
  await render(<MemberHome />);
  await push([{ year: shiftYear(thisYear, -2) }, { year: last }]);
  expect(screen.getByText('Expired')).toBeTruthy();
  expect(screen.getByText(formatYear(last))).toBeTruthy();
  expect(savedCard().year).toBe(last);
});

describe('the saved card', () => {
  test('shows at once, first as being checked, then as offline with when it was checked', async () => {
    (useSession as jest.Mock).mockReturnValue({ status: 'loading', uid: 'u1', user: null });
    saveCard();
    await render(<MemberHome />);
    expect(screen.getByText('Ann')).toBeTruthy();
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.getByText('Checking…')).toBeTruthy();
    expect(screen.queryByText(/^Offline/)).toBeNull();
    await advance(CHECKING_MS);
    expect(screen.queryByText('Checking…')).toBeNull();
    expect(screen.getByText(/^Offline\. Last checked /)).toBeTruthy();
  });

  test('is called offline straight away when the phone has no connection', async () => {
    const real = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!;
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: false } });
    try {
      saveCard();
      await render(<MemberHome />);
      expect(screen.getByText(/^Offline\. Last checked /)).toBeTruthy();
    } finally {
      Object.defineProperty(globalThis, 'navigator', real);
    }
  });

  test('the offline line goes away once the server answers', async () => {
    saveCard();
    await render(<MemberHome />);
    await push(PAID);
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.queryByText(/^Offline/)).toBeNull();
  });

  test.each([
    ['over a week old', -8 * DAY],
    ['from the future, so the phone clock was turned back', DAY],
  ])('%s: never says Active', async (_n, age) => {
    saveCard({ savedAt: Date.now() + age });
    await render(<MemberHome />);
    expect(screen.queryByText('Active')).toBeNull();
    expect(screen.queryByText('Out of date')).toBeNull();
    expect(screen.getByLabelText('Loading your card')).toBeTruthy();
    await advance(CHECKING_MS);
    expect(screen.queryByText('Active')).toBeNull();
    expect(screen.getByText('Go online to refresh your card')).toBeTruthy();
  });

  test('stops saying Active when it turns a week old while open', async () => {
    saveCard({ savedAt: Date.now() - 7 * DAY + 60_000 });
    await render(<MemberHome />);
    expect(screen.getByText('Active')).toBeTruthy();
    await advance(62_000);
    expect(screen.queryByText('Active')).toBeNull();
    expect(screen.getByText('Out of date')).toBeTruthy();
  });

  test('an Active one from a past year shows as expired', async () => {
    saveCard({ year: shiftYear(thisYear, -1) });
    await render(<MemberHome />);
    expect(screen.queryByText('Active')).toBeNull();
    expect(screen.getByText('Show this to an exec to renew.')).toBeTruthy();
  });

  test('without an approved photo it asks for ID instead of saying Active', async () => {
    saveCard({ photoPath: null, photoDataUrl: null });
    await render(<MemberHome />);
    expect(screen.queryByText('Active')).toBeNull();
    expect(screen.getByText('No approved photo')).toBeTruthy();
  });

  test('is only as new as the last answer from the server, not from the cache', async () => {
    await render(<MemberHome />);
    await push(PAID);
    const { savedAt } = savedCard();
    await advance(DAY);
    await push(PAID, true);
    expect(savedCard().savedAt).toBe(savedAt);
    expect(screen.getByText(/^Offline\. Last checked /)).toBeTruthy();
  });

  test.each([['exec', true], ['owner', true], ['member', false]])('for role %s remembers exec: %s, so a reload can keep exec pages', async (role, exec) => {
    signedIn({ role });
    await render(<MemberHome />);
    await push(PAID);
    expect(savedCard()).toMatchObject({ exec, owner: role === 'owner' });
  });
});

describe('the photo', () => {
  const shown = () => screen.getByLabelText('Member photo').props.source.uri;

  test('is not downloaded again when the saved card has the same one', async () => {
    saveCard();
    await render(<MemberHome />);
    await push(PAID);
    expect(shown()).toBe('data:image/jpeg;base64,SNAP');
    expect(photoDataUrl).not.toHaveBeenCalled();
    expect(savedCard().photoDataUrl).toBe('data:image/jpeg;base64,SNAP');
  });

  test('is replaced, on screen and in the saved card, when a new one was approved', async () => {
    saveCard({ photoPath: 'photos/u1/0.jpg' });
    await render(<MemberHome />);
    await push(PAID);
    expect(shown()).toBe('data:image/jpeg;base64,NEW');
    expect(savedCard()).toMatchObject({ photoPath: 'photos/u1/1.jpg', photoDataUrl: 'data:image/jpeg;base64,NEW' });
  });

  test('is tried again on return to the app after a failed download', async () => {
    (photoDataUrl as jest.Mock).mockRejectedValueOnce(new Error('offline'));
    await render(<MemberHome />);
    await push(PAID);
    expect(screen.queryByLabelText('Member photo')).toBeNull();
    await resume();
    expect(shown()).toBe('data:image/jpeg;base64,NEW');
  });

  test('that did not download says so, keeps trying by itself, and is not saved over the one in hand', async () => {
    (photoDataUrl as jest.Mock).mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
    await render(<MemberHome />);
    await push(PAID);
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.getByText("Photo didn't load")).toBeTruthy();
    await advance(PHOTO_RETRY_MS);
    expect(photoDataUrl).toHaveBeenCalledTimes(2);
    await advance(PHOTO_RETRY_MS);
    expect(photoDataUrl).toHaveBeenCalledTimes(2); // the wait doubles
    await advance(PHOTO_RETRY_MS);
    expect(shown()).toBe('data:image/jpeg;base64,NEW');
    expect(screen.queryByText("Photo didn't load")).toBeNull();
    expect(savedCard().photoDataUrl).toBe('data:image/jpeg;base64,NEW');
  });

  test('waiting for approval is said under the card', async () => {
    signedIn({ pendingPhotoPath: 'photos/u1/2.jpg' });
    await render(<MemberHome />);
    await push(PAID);
    expect(screen.getByText('Photo waiting for approval.')).toBeTruthy();
  });

  test('paid with no approved photo is not Active', async () => {
    signedIn({ photoPath: null });
    await render(<MemberHome />);
    await push(PAID);
    expect(screen.queryByText('Active')).toBeNull();
    expect(screen.getByText('Photo not approved yet. Show photo ID.')).toBeTruthy();
  });
});

describe('what to do next', () => {
  const PAY = 'Cash or e\u2011transfer.';
  const CONFIRM = 'Already paid this year? Confirm your email and your card turns on by itself.';

  test('not paid: how to pay', async () => {
    await render(<MemberHome />);
    await push([]);
    expect(screen.getByText('Not paid yet')).toBeTruthy();
    expect(screen.getByText(PAY)).toBeTruthy();
    expect(screen.queryByText(CONFIRM)).toBeNull(); // their email is confirmed
  });

  test('a payment that was undone counts as not paid', async () => {
    await render(<MemberHome />);
    await push([{ year: thisYear, voidedAt: 1 } as never]);
    expect(screen.getByText(PAY)).toBeTruthy();
  });

  test('an active card needs no instructions, confirmed email or not', async () => {
    (isEmailVerified as jest.Mock).mockReturnValue(false);
    await render(<MemberHome />);
    await push(PAID);
    expect(screen.queryByText(PAY)).toBeNull();
    expect(screen.queryByText(CONFIRM)).toBeNull();
  });

  test('email not confirmed: shows which address, and can send again once a minute', async () => {
    (isEmailVerified as jest.Mock).mockReturnValue(false);
    await render(<MemberHome />);
    await push([]);
    expect(screen.getByText(CONFIRM)).toBeTruthy();
    expect(screen.getByText('Signed in as ann@x.ca')).toBeTruthy();
    await press('Resend email');
    expect(screen.getByText('Sent. Check your inbox and your spam folder.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Resend email' })).toBeDisabled();
    await advance(60_000);
    expect(screen.getByRole('button', { name: 'Resend email' })).toBeEnabled();
  });

  test('a failed resend says why and can be tried again', async () => {
    (isEmailVerified as jest.Mock).mockReturnValue(false);
    (resendVerificationEmail as jest.Mock).mockRejectedValueOnce({ code: 'auth/too-many-requests' });
    await render(<MemberHome />);
    await push([]);
    await press('Resend email');
    expect(screen.getByText('Too many tries. Wait a minute and try again.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Resend email' })).toBeEnabled();
  });

  test('confirming the email in a mail app and coming back hides the notice and asks about the paid list', async () => {
    (isEmailVerified as jest.Mock).mockReturnValue(false);
    await render(<MemberHome />);
    await push([]);
    await resume();
    expect(claimImport).not.toHaveBeenCalled();
    (refreshEmailVerified as jest.Mock).mockResolvedValue(true);
    await resume();
    expect(screen.queryByText(CONFIRM)).toBeNull();
    expect(claimImport).toHaveBeenCalledTimes(1);
  });
});

describe('asking about the imported paid list', () => {
  test('waits for the server to confirm there is no payment', async () => {
    await render(<MemberHome />);
    await push([{ year: shiftYear(thisYear, -1) }], true);
    expect(claimImport).not.toHaveBeenCalled();
    await push([]);
    expect(claimImport).toHaveBeenCalledTimes(1);
    await push([]);
    expect(claimImport).toHaveBeenCalledTimes(1);
  });

  test('is never done for an active member', async () => {
    await render(<MemberHome />);
    await push(PAID);
    await advance(3 * CLAIM_RETRY_MS);
    expect(claimImport).not.toHaveBeenCalled();
  });

  test('is done again after a minute, so an exec can add them while they wait', async () => {
    await render(<MemberHome />);
    await push([]);
    await advance(CLAIM_RETRY_MS);
    expect(claimImport).toHaveBeenCalledTimes(2);
  });

  test('an error is tried again on the next answer', async () => {
    (claimImport as jest.Mock).mockRejectedValueOnce(new Error('offline'));
    await render(<MemberHome />);
    await push([]);
    await push([]);
    expect(claimImport).toHaveBeenCalledTimes(2);
  });

  test('a sign-in token from before the email was confirmed is renewed', async () => {
    (claimImport as jest.Mock).mockResolvedValueOnce({ claimed: false, reason: 'not-verified' });
    await render(<MemberHome />);
    await push([]);
    expect(refreshEmailVerified).toHaveBeenCalledTimes(1);
    await push([]);
    expect(claimImport).toHaveBeenCalledTimes(2);
  });

  test('someone who confirmed their email and reopened the page is not told to pay for another minute', async () => {
    (claimImport as jest.Mock).mockResolvedValueOnce({ claimed: false, reason: 'not-verified' }).mockResolvedValueOnce({ claimed: true });
    (refreshEmailVerified as jest.Mock).mockResolvedValue(true);
    await render(<MemberHome />);
    await push([]);
    expect(claimImport).toHaveBeenCalledTimes(2); // straight away, no timers advanced
    await push([]);
    expect(claimImport).toHaveBeenCalledTimes(2);
  });
});

describe('Sign out', () => {
  const confirm = () => act(async () => void fireEvent.press(screen.getAllByRole('button', { name: 'Sign out' }).at(-1)!));

  test('asks first and warns about the saved card; Cancel stays signed in', async () => {
    saveCard();
    await render(<MemberHome />);
    await press('Sign out');
    expect(screen.getByText(/removes the saved card from this phone/)).toBeTruthy();
    expect(signOutNow).not.toHaveBeenCalled();
    await press('Cancel');
    expect(screen.queryByText(/removes the saved card/)).toBeNull();
    expect(signOutNow).not.toHaveBeenCalled();
  });

  test('signs out once confirmed', async () => {
    await render(<MemberHome />);
    await press('Sign out');
    await confirm();
    expect(signOutNow).toHaveBeenCalledTimes(1);
  });
});
