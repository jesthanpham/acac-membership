import { act, renderHook } from '@testing-library/react-native';
import { isEmailVerified, refreshEmailVerified } from '@/auth/emailVerification';
import { RECHECK_MS, useEmailVerification } from '../useEmailVerification';

jest.mock('@/auth/emailVerification', () => ({
  isEmailVerified: jest.fn(() => false),
  refreshEmailVerified: jest.fn(async () => false),
  resendVerificationEmail: jest.fn(),
}));
jest.mock('@/ui/useOnResume', () => ({ useOnResume: () => {} }));

const refresh = refreshEmailVerified as jest.Mock;

beforeEach(() => {
  jest.useFakeTimers();
  refresh.mockClear();
  (isEmailVerified as jest.Mock).mockReturnValue(false);
});
afterEach(() => jest.useRealTimers());

test('keeps looking while the card stays open, so a link clicked on a laptop turns the card on without a reload', async () => {
  const hook = await renderHook(() => useEmailVerification('u1'));
  expect(refresh).toHaveBeenCalledTimes(1);
  await act(async () => jest.advanceTimersByTimeAsync(RECHECK_MS));
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(hook.result.current.verified).toBe(false);
  refresh.mockResolvedValueOnce(true);
  await act(async () => jest.advanceTimersByTimeAsync(RECHECK_MS));
  expect(hook.result.current.verified).toBe(true);
  // Confirmed: nothing left to ask.
  await act(async () => jest.advanceTimersByTimeAsync(RECHECK_MS * 3));
  expect(refresh).toHaveBeenCalledTimes(3);
});

test('does not ask for someone who is already confirmed, or signed out', async () => {
  (isEmailVerified as jest.Mock).mockReturnValue(true);
  await renderHook(() => useEmailVerification('u1'));
  await renderHook(() => useEmailVerification(null));
  await act(async () => jest.advanceTimersByTimeAsync(RECHECK_MS * 2));
  expect(refresh).not.toHaveBeenCalled();
});
