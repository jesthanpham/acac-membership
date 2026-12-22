import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { clearFocused, focused } from '@/ui/__tests__/focused';
import { FOCUS_DELAY_MS } from '@/ui/useInvalidFocus';
import SignIn from '../../../app/(auth)/sign-in';

jest.mock('@/firebase', () => ({ auth: { name: 'auth' } }));
jest.mock('firebase/auth', () => ({ signInWithEmailAndPassword: jest.fn(async () => ({ user: { uid: 'u1' } })) }));

const email = () => screen.getByPlaceholderText('Email');
const password = () => screen.getByPlaceholderText('Password');
const enter = () => act(async () => void fireEvent(password(), 'submitEditing'));

beforeEach(() => jest.clearAllMocks());

test('pressing Enter in the password field signs in', async () => {
  await render(<SignIn />);
  await fireEvent.changeText(email(), ' Mei@Example.com ');
  await fireEvent.changeText(password(), 'pw123456');
  await enter();
  expect(signInWithEmailAndPassword).toHaveBeenCalledWith({ name: 'auth' }, 'mei@example.com', 'pw123456');
});

test('an empty field is pointed out instead of sent', async () => {
  await render(<SignIn />);
  await fireEvent.changeText(email(), 'mei@example.com');
  expect(screen.queryByText('Enter your password.')).toBeNull();
  await enter();
  expect(screen.getByText('Enter your password.')).toBeTruthy();
  expect(screen.queryByText('Enter your email.')).toBeNull();
  expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
});

test('focus moves to the first field to fix', async () => {
  await render(<SignIn />);
  clearFocused();
  await enter();
  await act(() => new Promise((r) => setTimeout(r, FOCUS_DELAY_MS + 10)));
  expect(focused()).toEqual(['Email']);
});

test('the password can be shown and hidden', async () => {
  await render(<SignIn />);
  expect(password().props.secureTextEntry).toBe(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Show password' }));
  expect(password().props.secureTextEntry).toBe(false);
  await fireEvent.press(screen.getByRole('button', { name: 'Hide password' }));
  expect(password().props.secureTextEntry).toBe(true);
});

test.each([
  [{ code: 'auth/invalid-credential' }, 'Wrong email or password.'],
  [new Error('internal'), "Couldn't sign you in. Check your connection and try again."],
])('a failed sign-in (%p) says so and can be tried again', async (error, message) => {
  (signInWithEmailAndPassword as jest.Mock).mockRejectedValueOnce(error);
  await render(<SignIn />);
  await fireEvent.changeText(email(), 'mei@example.com');
  await fireEvent.changeText(password(), 'pw123456');
  await enter();
  expect(screen.getByText(message)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
});
