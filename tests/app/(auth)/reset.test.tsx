import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { sendPasswordResetEmail } from 'firebase/auth';
import Reset from '../../../app/(auth)/reset';

jest.mock('@/firebase', () => ({ auth: { name: 'auth' } }));
jest.mock('firebase/auth', () => ({ sendPasswordResetEmail: jest.fn() }));

const email = () => screen.getByPlaceholderText('Email');
const send = () => act(async () => void fireEvent.press(screen.getByRole('button', { name: 'Send reset link' })));
const SENT = 'If mei@example.com has an account, a reset link is on its way. Check your spam folder too.';

beforeEach(() => (sendPasswordResetEmail as jest.Mock).mockReset().mockResolvedValue(undefined));

test('sends a link to the cleaned-up address and says where it went', async () => {
  await render(<Reset />);
  await fireEvent.changeText(email(), ' Mei@Example.com ');
  await send();
  expect(sendPasswordResetEmail).toHaveBeenCalledWith({ name: 'auth' }, 'mei@example.com');
  expect(screen.getByText(SENT)).toBeTruthy();
});

test('Enter sends too', async () => {
  await render(<Reset />);
  await fireEvent.changeText(email(), 'mei@example.com');
  await act(async () => void fireEvent(email(), 'submitEditing'));
  expect(screen.getByText(SENT)).toBeTruthy();
});

test('says what is wrong with the address instead of sending', async () => {
  await render(<Reset />);
  await send();
  expect(screen.getByText('Enter your email.')).toBeTruthy();
  await fireEvent.changeText(email(), 'mei@');
  expect(screen.getByText("That doesn't look like an email address.")).toBeTruthy();
  await send();
  expect(sendPasswordResetEmail).not.toHaveBeenCalled();
});

test('an unknown address gets the same answer', async () => {
  (sendPasswordResetEmail as jest.Mock).mockRejectedValue({ code: 'auth/user-not-found' });
  await render(<Reset />);
  await fireEvent.changeText(email(), 'mei@example.com');
  await send();
  expect(screen.getByText(SENT)).toBeTruthy();
});

test('a failure says so and does not claim a link was sent', async () => {
  (sendPasswordResetEmail as jest.Mock).mockRejectedValue({ code: 'auth/network-request-failed' });
  await render(<Reset />);
  await fireEvent.changeText(email(), 'mei@example.com');
  await send();
  expect(screen.getByText('No connection. Check your internet and try again.')).toBeTruthy();
  expect(screen.queryByText(SENT)).toBeNull();
});
