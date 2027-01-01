import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { savePartner, setPartnerHidden, usePartnersState } from '@/data/partners';
import ManagePartners from '../../../app/(exec)/manage-partners';

const mockRouter = { dismissTo: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('@/firebase', () => ({ db: {} }));
let mockRole = 'owner';
jest.mock('@/auth/useSession', () => ({ useSession: () => ({ status: 'signed-in', uid: 'exec1', user: { role: mockRole } }) }));
jest.mock('@/data/partners', () => ({
  ...jest.requireActual('@/data/partners'),
  usePartnersState: jest.fn(),
  savePartner: jest.fn(async () => 'id'),
  setPartnerHidden: jest.fn(async () => {}),
}));

const p = (id: string, o: object = {}) => ({
  id, name: id, discount: '10% off', category: 'Food', address: null, url: null, hidden: false, sortOrder: 2, ...o,
});
const state = (o: object = {}) => (usePartnersState as jest.Mock).mockReturnValue({ partners: [p('Cafe'), p('Gym', { hidden: true })], loading: false, error: false, offline: false, ...o });
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const type = (label: string, text: string) => fireEvent.changeText(screen.getByLabelText(label), text);
beforeEach(() => {
  jest.clearAllMocks();
  state();
});

const POSITION = 'Position in list (1 = first)';

test('an exec who opens the address is told it is for owners', async () => {
  mockRole = 'exec';
  await render(<ManagePartners />);
  mockRole = 'owner';
  expect(screen.getByText('Only an owner can use this page')).toBeTruthy();
  expect(screen.queryByText('Cafe')).toBeNull();
});

test('lists everything and marks hidden ones', async () => {
  await render(<ManagePartners />);
  expect(screen.getByText('Cafe')).toBeTruthy();
  expect(screen.getAllByText('Hidden from members')).toHaveLength(1);
});

test('adds a partner at the end of the list by default', async () => {
  await render(<ManagePartners />);
  await press('Add partner');
  await type('Name', ' Pizza ');
  await type('Discount', '15%');
  await type('Category', 'Food');
  await type('Website (optional)', 'pizza.ca');
  await press('Add partner');
  expect(savePartner).toHaveBeenCalledWith({
    id: undefined, name: 'Pizza', discount: '15%', category: 'Food', address: '', url: 'pizza.ca', sortOrder: 3,
  });
  expect(screen.getByText('Added Pizza.')).toBeTruthy();
  expect(screen.queryByLabelText('Name')).toBeNull();
});

test('says what is wrong next to each field and saves nothing', async () => {
  await render(<ManagePartners />);
  await press('Add partner');
  await type('Name', 'x'.repeat(201));
  await type('Website (optional)', 'javascript:alert(1)');
  await type(POSITION, 'first');
  await press('Add partner');
  expect(screen.getByText('Use 200 characters or fewer.')).toBeTruthy();
  expect(screen.getByText('Enter the discount.')).toBeTruthy();
  expect(screen.getByText('Enter a category, like Food.')).toBeTruthy();
  expect(screen.getByText('Enter a web address, like example.com.')).toBeTruthy();
  expect(screen.getByText('Enter a whole number, like 1.')).toBeTruthy();
  expect(savePartner).not.toHaveBeenCalled();
});

test('tapping a partner opens its form in place of the row', async () => {
  await render(<ManagePartners />);
  await press('Edit Cafe');
  expect(screen.getByRole('header', { name: 'Edit Cafe' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Edit Cafe' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Edit Gym' })).toBeTruthy();
  await type('Discount', '20%');
  await type(POSITION, '1');
  await press('Save changes');
  expect(savePartner).toHaveBeenCalledWith(expect.objectContaining({ id: 'Cafe', discount: '20%', sortOrder: 1 }));
  expect(screen.getByText('Saved Cafe.')).toBeTruthy();
});

test('a new partner whose save timed out may be there already: it says to look before adding it again', async () => {
  const { SaveTimeoutError } = jest.requireActual('@/data/saving');
  (savePartner as jest.Mock).mockRejectedValueOnce(new SaveTimeoutError(true));
  await render(<ManagePartners />);
  await press('Add partner');
  await type('Name', 'Pizza');
  await type('Discount', '15%');
  await type('Category', 'Food');
  await press('Add partner');
  expect(screen.getByText("We can't tell if that was saved. Look for it in the list before you add it again.")).toBeTruthy();
});

test('a failed save keeps the form and never shows the raw error', async () => {
  (savePartner as jest.Mock).mockRejectedValueOnce(new Error('FirebaseError: 7 PERMISSION'));
  await render(<ManagePartners />);
  await press('Edit Cafe');
  await press('Save changes');
  expect(screen.getByText("Couldn't save the partner. Try again.")).toBeTruthy();
  expect(screen.queryByText(/FirebaseError/)).toBeNull();
  expect(screen.getByDisplayValue('Cafe')).toBeTruthy();
});

test('Hide and Show, with the name for screen readers only', async () => {
  await render(<ManagePartners />);
  expect(screen.getByText('Hide')).toBeTruthy();
  await press('Hide Cafe');
  expect(setPartnerHidden).toHaveBeenCalledWith('Cafe', true);
  await press('Show Gym');
  expect(setPartnerHidden).toHaveBeenCalledWith('Gym', false);
});

test('a failed Hide says so on that row, and a second tap while saving is ignored', async () => {
  let fail!: (e: Error) => void;
  (setPartnerHidden as jest.Mock).mockReturnValueOnce(new Promise((_, r) => (fail = r)));
  await render(<ManagePartners />);
  await press('Hide Cafe');
  await press('Hide Cafe');
  expect(setPartnerHidden).toHaveBeenCalledTimes(1);
  await act(async () => fail(new Error('x')));
  expect(screen.getByText("Couldn't hide it. Try again.")).toBeTruthy();
});

test('loading, offline and empty lists read differently', async () => {
  state({ partners: [], loading: true });
  const view = await render(<ManagePartners />);
  expect(screen.getByLabelText('Loading partners')).toBeTruthy();
  state({ partners: [], error: true });
  await view.rerender(<ManagePartners />);
  expect(screen.getByText("Couldn't load partners")).toBeTruthy();
  state({ partners: [], offline: true });
  await view.rerender(<ManagePartners />);
  expect(screen.getByText('No connection')).toBeTruthy();
  state({ partners: [] });
  await view.rerender(<ManagePartners />);
  expect(screen.getByText('No partners yet')).toBeTruthy();
});

test('offline keeps the list and says it may be old', async () => {
  state({ offline: true });
  await render(<ManagePartners />);
  expect(screen.getByText('Cafe')).toBeTruthy();
  expect(screen.getByText('No connection. This may be out of date.')).toBeTruthy();
});

test('Enter in a field saves', async () => {
  await render(<ManagePartners />);
  await press('Edit Cafe');
  await fireEvent(screen.getByLabelText('Discount'), 'submitEditing');
  expect(savePartner).toHaveBeenCalledTimes(1);
});

test('goes back to More', async () => {
  await render(<ManagePartners />);
  await press('Back to More');
  expect(mockRouter.dismissTo).toHaveBeenCalledWith('/more');
});
