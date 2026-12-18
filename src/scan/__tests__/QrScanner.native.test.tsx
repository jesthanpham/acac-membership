import { act, render } from '@testing-library/react-native';
import { QrScanner } from '../QrScanner';

const mockRequest = jest.fn();
let mockCamera: { onMountError?: () => void } | null = null;
jest.mock('expo-camera', () => ({
  Camera: { requestCameraPermissionsAsync: () => mockRequest() },
  CameraView: (p: { onMountError?: () => void }) => {
    mockCamera = p;
    return null;
  },
}));

beforeEach(() => {
  mockCamera = null;
  mockRequest.mockReset();
});

test('a refused permission is reported and no camera is mounted', async () => {
  mockRequest.mockResolvedValue({ granted: false });
  const onError = jest.fn();
  await render(<QrScanner onScan={() => {}} onError={onError} />);
  expect(onError).toHaveBeenCalledWith('permission');
  expect(mockCamera).toBeNull();
});

test('a camera that fails to mount is reported', async () => {
  mockRequest.mockResolvedValue({ granted: true });
  const onError = jest.fn();
  await render(<QrScanner onScan={() => {}} onError={onError} />);
  await act(async () => mockCamera?.onMountError?.());
  expect(onError).toHaveBeenCalledWith('camera');
});
