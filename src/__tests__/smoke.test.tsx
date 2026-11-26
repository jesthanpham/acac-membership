import { render, screen } from '@testing-library/react-native';
import SignIn from '../../app/(auth)/sign-in';

test('sign-in screen renders its heading', async () => {
  await render(<SignIn />);
  expect(screen.getByText('Sign in')).toBeTruthy();
});
