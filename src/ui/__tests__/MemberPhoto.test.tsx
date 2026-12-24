import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { photoObjectUrl } from '@/data/photos';
import { MemberPhoto } from '../MemberPhoto';
import { resetPhotos } from '../usePhotoUrl';

// A photo that leaves the screen is kept for a while on a real timer; the last test's would outlive the file.
afterAll(resetPhotos);

jest.mock('@/data/photos', () => ({ photoObjectUrl: jest.fn() }));
const load = photoObjectUrl as jest.Mock;

beforeEach(() => {
  resetPhotos();
  URL.revokeObjectURL = jest.fn();
});

test('no photo, loading and failed to load each say something different', async () => {
  const view = await render(<MemberPhoto name="Mai Tran" photoPath={null} />);
  expect(screen.getByText('No photo')).toBeTruthy();

  load.mockReturnValue(new Promise(() => {}));
  await view.rerender(<MemberPhoto name="Mai Tran" photoPath="a.jpg" />);
  expect(screen.getByText('Loading photo…')).toBeTruthy();

  load.mockRejectedValue(new Error('offline'));
  await view.rerender(<MemberPhoto name="Mai Tran" photoPath="b.jpg" />);
  await act(async () => {});
  expect(screen.getByText("Photo didn't load")).toBeTruthy();
  expect(screen.queryByText('No photo')).toBeNull();
});

test('settles once, when the image is on screen', async () => {
  load.mockImplementation(async (p: string) => `blob:${p}`);
  const onSettled = jest.fn();
  const view = await render(<MemberPhoto name="Mai Tran" photoPath="a.jpg" onSettled={onSettled} />);
  await act(async () => {});
  expect(onSettled).not.toHaveBeenCalled();
  await fireEvent(screen.getByLabelText('Photo of Mai Tran'), 'load');
  expect(onSettled.mock.calls).toEqual([['loaded']]);
  expect(screen.queryByText('Loading photo…')).toBeNull();
  await view.rerender(<MemberPhoto name="Mai Tran" photoPath="b.jpg" onSettled={onSettled} />);
  await fireEvent(screen.getByLabelText('Photo of Mai Tran'), 'error');
  expect(onSettled.mock.calls).toEqual([['loaded'], ['failed']]);
});
