import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { signInWithEmailAndPassword } from 'firebase/auth';
import SignIn from '../../../app/(auth)/sign-in';

jest.mock('@/firebase', () => ({ auth: { name: 'auth' } }));
jest.mock('firebase/auth', () => ({ signInWithEmailAndPassword: jest.fn(async () => ({ user: { uid: 'u1' } })) }));

beforeEach(() => jest.clearAllMocks());

test('pressing Enter in the password field signs in', async () => {
  await render(<SignIn />);
  await fireEvent.changeText(screen.getByPlaceholderText('Email'), ' Mei@Example.com ');
  await fireEvent.changeText(screen.getByPlaceholderText('Password'), 'pw123456');
  await fireEvent(screen.getByPlaceholderText('Password'), 'submitEditing');
  await waitFor(() => expect(signInWithEmailAndPassword).toHaveBeenCalledWith({ name: 'auth' }, 'mei@example.com', 'pw123456'));
});

test('pressing Enter with an empty field does nothing', async () => {
  await render(<SignIn />);
  await fireEvent.changeText(screen.getByPlaceholderText('Email'), 'mei@example.com');
  await fireEvent(screen.getByPlaceholderText('Password'), 'submitEditing');
  expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
});
