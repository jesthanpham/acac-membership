import { act, renderHook } from '@testing-library/react-native';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { installFakeStorage } from '@/card/__tests__/fakeStorage';
import { MISSING_DOC_GRACE_MS, RETRY_BASE_MS, retrySession, SessionProvider, signOutNow, useSession } from '../useSession';
import { whileSigningUp } from '../signingUp';

type SnapCb = (s: unknown) => void;
type ErrCb = (e: unknown) => void;
let authCb: (u: { uid: string } | null) => void;
let mockSnaps: { next: SnapCb; err: ErrCb; unsub: jest.Mock }[];

jest.mock('@/firebase', () => ({ auth: {}, db: {} }));
jest.mock('firebase/auth', () => ({
  onAuthStateChanged: jest.fn((_a: unknown, cb: typeof authCb) => {
    authCb = cb;
    return jest.fn();
  }),
  signOut: jest.fn(),
}));
jest.mock('firebase/firestore', () => ({
  doc: jest.fn(() => ({})),
  onSnapshot: jest.fn((_ref: unknown, _opts: unknown, next: SnapCb, err: ErrCb) => {
    const unsub = jest.fn();
    mockSnaps.push({ next, err, unsub });
    return unsub;
  }),
}));

const snap = (exists: boolean, fromCache: boolean, hasPendingWrites = false) => ({
  exists: () => exists,
  data: () => ({ name: 'Ada', role: 'member' }),
  metadata: { fromCache, hasPendingWrites },
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockSnaps = [];
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function signedIn() {
  const hook = await renderHook(() => useSession(), { wrapper: SessionProvider });
  await act(async () => authCb({ uid: 'u1' }));
  return hook;
}

test('signed out when no auth user', async () => {
  const hook = await renderHook(() => useSession(), { wrapper: SessionProvider });
  expect(hook.result.current.status).toBe('loading');
  await act(async () => authCb(null));
  expect(hook.result.current.status).toBe('signed-out');
});

test('doc present -> signed-in', async () => {
  const hook = await signedIn();
  await act(async () => mockSnaps[0].next(snap(true, false)));
  expect(hook.result.current).toMatchObject({ status: 'signed-in', uid: 'u1' });
});

test('doc missing from the server -> needs-profile after the grace period', async () => {
  const hook = await signedIn();
  await act(async () => mockSnaps[0].next(snap(false, false)));
  expect(hook.result.current.status).toBe('loading');
  await act(async () => jest.advanceTimersByTime(MISSING_DOC_GRACE_MS + 1));
  expect(hook.result.current).toMatchObject({ status: 'needs-profile', uid: 'u1' });
});

test('doc appearing during the grace period wins', async () => {
  const hook = await signedIn();
  await act(async () => mockSnaps[0].next(snap(false, false)));
  await act(async () => mockSnaps[0].next(snap(true, false)));
  await act(async () => jest.advanceTimersByTime(MISSING_DOC_GRACE_MS * 2));
  expect(hook.result.current.status).toBe('signed-in');
});

test('doc missing only from cache stays loading forever', async () => {
  const hook = await signedIn();
  await act(async () => mockSnaps[0].next(snap(false, true)));
  await act(async () => jest.advanceTimersByTime(60000));
  expect(hook.result.current.status).toBe('loading');
});

test('no needs-profile while createAccount is running', async () => {
  const hook = await signedIn();
  let release!: () => void;
  const pending = whileSigningUp(() => new Promise<void>((r) => (release = r)));
  await act(async () => mockSnaps[0].next(snap(false, false)));
  await act(async () => jest.advanceTimersByTime(MISSING_DOC_GRACE_MS + 1));
  expect(hook.result.current.status).toBe('loading');
  release();
  await act(async () => {
    await pending;
  });
});

test('during sign-up, a profile the server has not confirmed is still loading; the confirmed one signs in', async () => {
  const hook = await signedIn();
  let release!: () => void;
  const pending = whileSigningUp(() => new Promise<void>((r) => (release = r)));
  await act(async () => mockSnaps[0].next(snap(true, true, true)));
  expect(hook.result.current).toMatchObject({ status: 'loading', user: null, uid: 'u1' });
  await act(async () => mockSnaps[0].next(snap(true, false)));
  expect(hook.result.current.status).toBe('signed-in');
  await act(async () => {
    release();
    await pending;
  });
});

test('a sign-up that is given up on never shows as signed in', async () => {
  const seen: string[] = [];
  await renderHook(() => seen.push(useSession().status), { wrapper: SessionProvider });
  await act(async () => authCb({ uid: 'u1' }));
  await act(async () => {
    await whileSigningUp(async () => {
      mockSnaps[0].next(snap(true, true, true));
      authCb(null); // createAccount removed the account
    });
  });
  expect(seen).not.toContain('signed-in');
  expect(seen.at(-1)).toBe('signed-out');
});

test('outside sign-up, an unsaved change to the profile does not interrupt the session', async () => {
  const hook = await signedIn();
  await act(async () => mockSnaps[0].next(snap(true, false, true)));
  expect(hook.result.current.status).toBe('signed-in');
});

test('retrySession asks again at once after an error, and only then', async () => {
  const hook = await signedIn();
  await act(async () => mockSnaps[0].err(new Error('unavailable')));
  await act(async () => retrySession());
  expect(mockSnaps).toHaveLength(2);
  await act(async () => jest.advanceTimersByTime(60_000)); // the automatic try it replaced does not also run
  expect(mockSnaps).toHaveLength(2);
  await act(async () => mockSnaps[1].next(snap(true, false)));
  expect(hook.result.current.status).toBe('signed-in');
  await act(async () => retrySession());
  expect(mockSnaps).toHaveLength(2);
});

test('snapshot error -> error state with backoff retry, never signed-out', async () => {
  const hook = await signedIn();
  await act(async () => mockSnaps[0].err(new Error('denied')));
  expect(hook.result.current).toMatchObject({ status: 'error', uid: 'u1' });
  await act(async () => jest.advanceTimersByTime(RETRY_BASE_MS));
  expect(mockSnaps).toHaveLength(2);
  await act(async () => mockSnaps[1].err(new Error('again')));
  expect(hook.result.current.status).toBe('error');
  await act(async () => jest.advanceTimersByTime(RETRY_BASE_MS * 2));
  expect(mockSnaps).toHaveLength(3);
  await act(async () => mockSnaps[2].next(snap(true, false)));
  expect(hook.result.current.status).toBe('signed-in');
});

test('every caller shares one session and one auth subscription', async () => {
  const hook = await renderHook(() => [useSession(), useSession()], { wrapper: SessionProvider });
  await act(async () => authCb({ uid: 'u1' }));
  expect(onAuthStateChanged).toHaveBeenCalledTimes(1);
  expect(hook.result.current[0]).toBe(hook.result.current[1]);
  expect(hook.result.current[0]).toMatchObject({ status: 'loading', uid: 'u1' });
});

test('useSession outside <SessionProvider> throws', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await expect(renderHook(() => useSession())).rejects.toThrow('useSession must be used inside <SessionProvider>');
});

test('signOutNow clears the saved card before signing out (every sign-out path uses it)', () => {
  installFakeStorage();
  localStorage.setItem('acac.card.v1', '{}');
  void signOutNow();
  expect(localStorage.getItem('acac.card.v1')).toBeNull();
  expect(signOut).toHaveBeenCalled();
});
