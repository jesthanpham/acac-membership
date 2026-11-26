import { render, screen } from '@testing-library/react-native';
import SignIn from '../../app/(auth)/sign-in';

jest.mock('firebase/auth', () => ({ signInWithEmailAndPassword: jest.fn() }));
jest.mock('@/firebase', () => ({ auth: {}, db: {}, storage: {}, functions: {} }));

test('sign-in screen renders its heading', async () => {
  await render(<SignIn />);
  expect(screen.getByRole('header', { name: 'Sign in' })).toBeTruthy();
});
