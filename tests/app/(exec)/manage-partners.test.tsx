import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { savePartner, setPartnerHidden, usePartnersState } from '@/data/partners';
import ExecPartners from '../../../app/(exec)/manage-partners';

jest.mock('@/firebase', () => ({ db: {} }));
jest.mock('@/data/partners', () => ({
  ...jest.requireActual('@/data/partners'),
  usePartnersState: jest.fn(),
  savePartner: jest.fn(async () => 'id'),
  setPartnerHidden: jest.fn(async () => {}),
}));

const p = (id: string, o: object = {}) => ({
  id, name: id, discount: '10% off', category: 'Food', address: null, url: null, hidden: false, sortOrder: 2, ...o,
});
beforeEach(() => {
  jest.clearAllMocks();
  (usePartnersState as jest.Mock).mockReturnValue({ partners: [p('Cafe'), p('Gym', { hidden: true })], loading: false, error: false });
});

test('execs list everything and mark hidden ones', async () => {
  await render(<ExecPartners />);
  expect(usePartnersState).toHaveBeenCalledWith(true);
  expect(screen.getByText('Cafe')).toBeTruthy();
  expect(screen.getAllByText('Hidden')).toHaveLength(1);
});

test('adds a partner', async () => {
  await render(<ExecPartners />);
  await fireEvent.changeText(screen.getByPlaceholderText('Name'), 'Pizza');
  await fireEvent.changeText(screen.getByPlaceholderText('Discount'), '15%');
  await fireEvent.changeText(screen.getByPlaceholderText('Category'), 'Food');
  await fireEvent.changeText(screen.getByPlaceholderText('Website (optional)'), 'pizza.ca');
  await fireEvent.press(screen.getByLabelText('Save'));
  await waitFor(() => expect(savePartner).toHaveBeenCalled());
  expect(savePartner).toHaveBeenCalledWith({
    id: undefined, name: 'Pizza', discount: '15%', category: 'Food', address: '', url: 'pizza.ca', sortOrder: 0,
  });
});

test('shows the validation message from savePartner', async () => {
  (savePartner as jest.Mock).mockRejectedValueOnce(new Error('Enter the discount.'));
  await render(<ExecPartners />);
  await fireEvent.press(screen.getByLabelText('Save'));
  expect(await screen.findByText('Enter the discount.')).toBeTruthy();
});

test('tapping a partner edits it, keeping its id', async () => {
  await render(<ExecPartners />);
  await fireEvent.press(screen.getByText('Cafe'));
  expect(screen.getByDisplayValue('Cafe')).toBeTruthy();
  await fireEvent.changeText(screen.getByPlaceholderText('Discount'), '20%');
  await fireEvent.press(screen.getByLabelText('Save'));
  await waitFor(() => expect(savePartner).toHaveBeenCalledWith(expect.objectContaining({ id: 'Cafe', discount: '20%', sortOrder: 2 })));
});

test('hide and show toggles', async () => {
  await render(<ExecPartners />);
  await fireEvent.press(screen.getByLabelText('Hide Cafe'));
  expect(setPartnerHidden).toHaveBeenCalledWith('Cafe', true);
  await fireEvent.press(screen.getByLabelText('Show Gym'));
  expect(setPartnerHidden).toHaveBeenCalledWith('Gym', false);
});
