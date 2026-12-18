import { act, create } from 'react-test-renderer';
import { QrScanner } from '../QrScanner.web';

let mockStart: () => Promise<void> = async () => {};
const mockInstances: { pause: jest.Mock; stop: jest.Mock; destroy: jest.Mock; start: jest.Mock }[] = [];
jest.mock('qr-scanner', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => {
    const inst = {
      pause: jest.fn(async () => true),
      stop: jest.fn(),
      destroy: jest.fn(),
      start: jest.fn(() => mockStart()),
    };
    mockInstances.push(inst);
    return inst;
  }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const setNavigator = (over: { mediaDevices?: unknown; permissions?: unknown }) => {
  for (const key of ['mediaDevices', 'permissions'] as const) {
    Object.defineProperty(globalThis.navigator, key, { value: over[key], configurable: true });
  }
};
const named = (name: string) => Object.assign(new Error(name), { name });
const renderScanner = async (onError: jest.Mock) => {
  let tree!: ReturnType<typeof create>;
  await act(async () => {
    tree = create(<QrScanner onScan={() => {}} onError={onError} />, { createNodeMock: () => ({}) });
  });
  return tree;
};

beforeEach(() => {
  mockInstances.length = 0;
  mockStart = async () => {};
  setNavigator({});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test('unmount stops the stream immediately and destroys the scanner', async () => {
  let tree!: ReturnType<typeof create>;
  await act(async () => {
    tree = create(<QrScanner onScan={() => {}} onError={() => {}} />, { createNodeMock: () => ({}) });
  });
  const inst = mockInstances[0];
  expect(inst.start).toHaveBeenCalled();
  await act(async () => tree.unmount());
  expect(inst.pause).toHaveBeenCalledWith(true);
  expect(inst.destroy).toHaveBeenCalledTimes(1);
});

// qr-scanner swallows the browser's own error and always rejects with this string, whatever went wrong.
const libraryFailure = () => Promise.reject('Camera not found.');

describe('when the camera does not start', () => {
  test('a blocked camera is reported as a permission problem, without prompting again', async () => {
    mockStart = libraryFailure;
    const getUserMedia = jest.fn();
    setNavigator({ mediaDevices: { getUserMedia }, permissions: { query: async () => ({ state: 'denied' }) } });
    const onError = jest.fn();
    await renderScanner(onError);
    expect(onError).toHaveBeenCalledWith('permission');
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  test('a browser that cannot query the permission is asked for the camera to learn why it failed', async () => {
    mockStart = libraryFailure;
    setNavigator({
      mediaDevices: { getUserMedia: jest.fn().mockRejectedValue(named('NotAllowedError')) },
      permissions: { query: jest.fn().mockRejectedValue(new TypeError('camera')) },
    });
    const onError = jest.fn();
    await renderScanner(onError);
    expect(onError).toHaveBeenCalledWith('permission');
  });

  test('no camera is reported as a camera problem', async () => {
    mockStart = libraryFailure;
    setNavigator({ mediaDevices: { getUserMedia: jest.fn().mockRejectedValue(named('NotFoundError')) } });
    const onError = jest.fn();
    await renderScanner(onError);
    expect(onError).toHaveBeenCalledWith('camera');
  });

  test('a browser with no camera support is a camera problem', async () => {
    mockStart = libraryFailure;
    const onError = jest.fn();
    await renderScanner(onError);
    expect(onError).toHaveBeenCalledWith('camera');
  });

  test('a stream opened only to find the cause is stopped', async () => {
    mockStart = libraryFailure;
    const stop = jest.fn();
    setNavigator({ mediaDevices: { getUserMedia: jest.fn().mockResolvedValue({ getTracks: () => [{ stop }] }) } });
    const onError = jest.fn();
    await renderScanner(onError);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith('camera');
  });

  test('a play() cut short by a pause is not an error', async () => {
    mockStart = () => Promise.reject(named('AbortError'));
    const onError = jest.fn();
    await renderScanner(onError);
    expect(onError).not.toHaveBeenCalled();
  });

  test('a failure that arrives after unmount is not reported', async () => {
    let fail!: (e: unknown) => void;
    mockStart = () => new Promise((_, reject) => (fail = reject));
    const onError = jest.fn();
    const tree = await renderScanner(onError);
    await act(async () => tree.unmount());
    await act(async () => fail('Camera not found.'));
    expect(onError).not.toHaveBeenCalled();
  });
});
