import { fireEvent, render, screen } from '@testing-library/react-native';
import NotFound from '../../app/+not-found';

const mockReplace = jest.fn();
let mockUid: string | null;
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock('@/auth/useSession', () => ({ useSession: () => ({ uid: mockUid }) }));

test.each([
  ['a member', 'u1', 'Go to my card', '/'],
  ['a visitor', null, 'Go to the start page', '/welcome'],
])('a wrong link sends %s somewhere they can use', async (_who, uid, label, to) => {
  mockUid = uid;
  await render(<NotFound />);
  await fireEvent.press(screen.getByRole('button', { name: label }));
  expect(mockReplace).toHaveBeenLastCalledWith(to);
});
