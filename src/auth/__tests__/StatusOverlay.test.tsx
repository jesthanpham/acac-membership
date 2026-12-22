import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SPINNER_SIGN_OUT_MS, StatusOverlay } from '../StatusOverlay';
import { retrySession, signOutNow, useSession } from '../useSession';

jest.mock('../useSession', () => ({ useSession: jest.fn(), retrySession: jest.fn(), signOutNow: jest.fn() }));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  (useSession as jest.Mock).mockReturnValue({ uid: 'u1' });
});
afterEach(() => jest.useRealTimers());

test("can't reach the server: Retry and Sign out both work", async () => {
  await render(<StatusOverlay spinner={false} serverError />);
  await fireEvent.press(screen.getByRole('button', { name: 'Retry' }));
  expect(retrySession).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Retry' })).toBeDisabled();
  await act(async () => void jest.advanceTimersByTime(3000));
  expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled();
  await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
  expect(signOutNow).toHaveBeenCalledTimes(1);
});

test('a long load explains itself and offers a way out', async () => {
  await render(<StatusOverlay spinner serverError={false} />);
  expect(screen.getByLabelText('Loading')).toBeTruthy();
  expect(screen.queryByText(/taking a while/)).toBeNull();
  await act(async () => void jest.advanceTimersByTime(SPINNER_SIGN_OUT_MS));
  expect(screen.getByText('This is taking a while. Check your connection.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
});
