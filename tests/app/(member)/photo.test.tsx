import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { launchCameraAsync, launchImageLibraryAsync } from 'expo-image-picker';
import { useSession } from '@/auth/useSession';
import { preparePhoto } from '@/data/photos';
import { submitNewPhoto } from '@/data/users';
import ChangePhoto from '../../../app/(member)/photo';

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ canGoBack: () => false, replace: mockReplace }) }));
jest.mock('expo-image-picker', () => ({ launchCameraAsync: jest.fn(), launchImageLibraryAsync: jest.fn(), CameraType: { front: 'front' } }));
jest.mock('@/auth/useSession', () => ({ useSession: jest.fn() }));
jest.mock('@/data/photos', () => ({ preparePhoto: jest.fn() }));
jest.mock('@/data/users', () => ({ submitNewPhoto: jest.fn() }));

const press = (name: string) => act(async () => void fireEvent.press(screen.getByRole('button', { name })));
const picks = (from: unknown, asset: object) => (from as jest.Mock).mockResolvedValueOnce({ canceled: false, assets: [asset] });
const session = (user: object) => (useSession as jest.Mock).mockReturnValue({ status: 'signed-in', uid: 'u1', user: { photoPath: 'photos/u1/1.jpg', pendingPhotoPath: null, ...user } });

beforeEach(() => {
  jest.resetAllMocks();
  session({});
});

test('sends the picked photo and says it is waiting, with the picker empty again', async () => {
  const jpeg = new Blob(['p']);
  (preparePhoto as jest.Mock).mockResolvedValue(jpeg);
  await render(<ChangePhoto />);
  expect(screen.getByText('Your card keeps the current photo until an exec approves the new one.')).toBeTruthy();
  picks(launchImageLibraryAsync, { uri: 'blob:1', width: 900, mimeType: 'image/png', fileSize: 1234 });
  await press('Choose from library');
  expect(screen.getByLabelText('Your new photo').props.source.uri).toBe('blob:1');
  await press('Send for approval');
  expect(preparePhoto).toHaveBeenCalledWith('blob:1', expect.objectContaining({ type: 'image/png', size: 1234 }));
  expect(submitNewPhoto).toHaveBeenCalledWith('u1', jpeg);
  expect(screen.getByText('Sent. Photo waiting for approval.')).toBeTruthy();
  expect(screen.queryByLabelText('Your new photo')).toBeNull();
});

test('pressing send with no photo says what is missing', async () => {
  await render(<ChangePhoto />);
  await press('Send for approval');
  expect(screen.getByText('Take a selfie or choose a photo first.')).toBeTruthy();
  expect(submitNewPhoto).not.toHaveBeenCalled();
});

test('a file that is too big shows the reason and keeps the photo picked', async () => {
  (preparePhoto as jest.Mock).mockRejectedValue(Object.assign(new Error('That photo is over 15 MB. Pick a smaller one.'), { name: 'PhotoFileError' }));
  await render(<ChangePhoto />);
  picks(launchCameraAsync, { uri: 'blob:1' });
  await press('Take selfie');
  await press('Send for approval');
  expect(screen.getByText('That photo is over 15 MB. Pick a smaller one.')).toBeTruthy();
  expect(screen.getByLabelText('Your new photo')).toBeTruthy();
});

test('a failed send can be tried again', async () => {
  (submitNewPhoto as jest.Mock).mockRejectedValueOnce(new Error('boom'));
  await render(<ChangePhoto />);
  picks(launchCameraAsync, { uri: 'blob:1' });
  await press('Take selfie');
  await press('Send for approval');
  expect(screen.getByText("Couldn't send your photo. Try again.")).toBeTruthy();
  await press('Send for approval');
  expect(screen.getByText('Sent. Photo waiting for approval.')).toBeTruthy();
});

test.each([
  ['the camera fails', () => (launchCameraAsync as jest.Mock).mockRejectedValueOnce(new Error('no')), "The camera didn't open. Choose a photo from your library instead."],
  ['nothing comes back', () => (launchCameraAsync as jest.Mock).mockResolvedValueOnce({ canceled: false, assets: [] }), "The camera didn't open. Choose a photo from your library instead."],
  ['the file is not a photo', () => (launchCameraAsync as jest.Mock).mockRejectedValueOnce(new Error('Unsupported file type: text/plain.')), 'That file is not a photo. Pick a JPG or PNG.'],
  ['the browser cannot read it', () => picks(launchCameraAsync, { uri: 'blob:x', width: 0 }), "Couldn't open that photo. Try another one."],
])('says what to do when %s', async (_n, arrange, message) => {
  arrange();
  await render(<ChangePhoto />);
  await press('Take selfie');
  expect(screen.getByText(message)).toBeTruthy();
});

test('backing out of the camera keeps the photo picked before', async () => {
  await render(<ChangePhoto />);
  picks(launchCameraAsync, { uri: 'blob:1' });
  await press('Take selfie');
  (launchCameraAsync as jest.Mock).mockResolvedValueOnce({ canceled: true, assets: null });
  await press('Retake selfie');
  expect(screen.getByLabelText('Your new photo').props.source.uri).toBe('blob:1');
  expect(screen.queryByRole('alert')).toBeNull();
});

test('a photo already waiting is mentioned', async () => {
  session({ pendingPhotoPath: 'photos/u1/2.jpg' });
  await render(<ChangePhoto />);
  expect(screen.getByText('Photo waiting for approval. Sending another one replaces it.')).toBeTruthy();
});

test('Back goes to the card even when the page was opened directly', async () => {
  await render(<ChangePhoto />);
  await press('Back to my card');
  expect(mockReplace).toHaveBeenCalledWith('/');
});
