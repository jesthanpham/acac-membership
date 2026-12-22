import { act, create } from 'react-test-renderer';
import { recoverFromChunkError } from '@/pwa/chunkRecovery';
import { HIDDEN_STOP_MS, QrScanner } from '../QrScanner.web';

let mockStart: () => Promise<void> = async () => {};
type Instance = { pause: jest.Mock; stop: jest.Mock; destroy: jest.Mock; start: jest.Mock; read: (text: string) => void };
const mockInstances: Instance[] = [];
jest.mock('@/pwa/chunkRecovery', () => ({ recoverFromChunkError: jest.fn(() => false) }));
jest.mock('qr-scanner', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation((_video: unknown, onDecode: (r: { data: string }) => void) => {
    const inst = {
      read: (data: string) => onDecode({ data }),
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

/** Enough of a page to hide and show it. */
let page: { hidden: boolean; listeners: Set<() => void> };
const realDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
const setHidden = async (hidden: boolean) => {
  page.hidden = hidden;
  await act(async () => page.listeners.forEach((fn) => fn()));
};

beforeEach(() => {
  const listeners = new Set<() => void>();
  page = { hidden: false, listeners };
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: Object.assign(page, {
      addEventListener: (_: string, fn: () => void) => void listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => void listeners.delete(fn),
    }),
  });
  mockInstances.length = 0;
  mockStart = async () => {};
  setNavigator({});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  jest.useRealTimers();
  if (realDocument) Object.defineProperty(globalThis, 'document', realDocument);
  else delete (globalThis as { document?: unknown }).document;
  jest.restoreAllMocks();
});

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

  test('a missing code file reloads the app instead of blaming the camera', async () => {
    mockStart = libraryFailure;
    (recoverFromChunkError as jest.Mock).mockReturnValueOnce(true);
    const onError = jest.fn();
    await renderScanner(onError);
    expect(onError).not.toHaveBeenCalled();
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

test('pausing ignores what is read but leaves the camera running', async () => {
  const onScan = jest.fn();
  let tree!: ReturnType<typeof create>;
  const at = (paused: boolean) => <QrScanner onScan={onScan} onError={() => {}} paused={paused} />;
  await act(async () => {
    tree = create(at(false), { createNodeMock: () => ({}) });
  });
  const inst = mockInstances[0];
  inst.read('one');
  await act(async () => tree.update(at(true)));
  inst.read('two');
  await act(async () => tree.update(at(false)));
  inst.read('three');
  expect(onScan.mock.calls).toEqual([['one'], ['three']]);
  expect(inst.pause).not.toHaveBeenCalled();
  expect(inst.start).toHaveBeenCalledTimes(1);
  expect(mockInstances).toHaveLength(1);
});

describe('hiding the page', () => {
  const renderLive = async (onError = jest.fn()) => {
    const video = { paused: false, play: jest.fn(async () => {}), srcObject: { getVideoTracks: () => [{ readyState: 'live' }] } };
    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(<QrScanner onScan={() => {}} onError={onError} />, { createNodeMock: () => video });
    });
    return { video, tree, inst: mockInstances[0] };
  };
  const wait = (ms: number) => act(async () => void jest.advanceTimersByTime(ms));
  beforeEach(() => jest.useFakeTimers());

  test('for a moment keeps the camera, and plays the video again if the browser stopped it', async () => {
    const { inst, video } = await renderLive();
    await setHidden(true);
    await wait(HIDDEN_STOP_MS - 1000);
    video.paused = true;
    await setHidden(false);
    await wait(HIDDEN_STOP_MS);
    expect(inst.pause).not.toHaveBeenCalled();
    expect(inst.start).toHaveBeenCalledTimes(1);
    expect(video.play).toHaveBeenCalledTimes(1);
  });

  test('for longer turns the camera off, and on again on return', async () => {
    const { inst } = await renderLive();
    await setHidden(true);
    await wait(HIDDEN_STOP_MS + 100);
    expect(inst.pause).toHaveBeenCalledWith(true);
    expect(inst.start).toHaveBeenCalledTimes(1);
    await setHidden(false);
    expect(inst.start).toHaveBeenCalledTimes(2);
  });

  test('restarts at once when the phone took the camera away', async () => {
    const { inst, video } = await renderLive();
    await setHidden(true);
    video.srcObject = { getVideoTracks: () => [{ readyState: 'ended' }] };
    await setHidden(false);
    expect(inst.start).toHaveBeenCalledTimes(2);
  });

  test('a camera that does not come back is reported', async () => {
    const onError = jest.fn();
    await renderLive(onError);
    await setHidden(true);
    await wait(HIDDEN_STOP_MS + 100);
    mockStart = libraryFailure;
    await setHidden(false);
    expect(onError).toHaveBeenCalledWith('camera');
  });

  test('nothing restarts after unmount', async () => {
    const { inst, tree } = await renderLive();
    await setHidden(true);
    await act(async () => tree.unmount());
    await setHidden(false);
    expect(inst.start).toHaveBeenCalledTimes(1);
    expect(page.listeners.size).toBe(0);
  });
});
