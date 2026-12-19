import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { photoDownloadUrl } from '@/data/photos';
import { resetTimedOutCheckIns } from '@/scan/timedOutCheckIns';
import { color } from '@/ui/theme';
import EventScan from '../../../../app/(exec)/events/[id]/scan';

let mockOnScan: (t: string) => void = () => {};
let mockOnError: (p: 'permission' | 'camera') => void = () => {};
let mockMounts = 0;
let mockPaused: boolean | undefined;
let mockFocused = true;
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), canGoBack: () => true }),
  useIsFocused: () => mockFocused,
  useLocalSearchParams: () => ({ id: 'ev1' }),
}));
jest.mock('@/scan/QrScanner', () => ({
  QrScanner: (p: { onScan: (t: string) => void; onError: typeof mockOnError; paused?: boolean }) => {
    mockOnScan = p.onScan;
    mockOnError = p.onError;
    jest.requireActual('react').useEffect(() => {
      mockMounts += 1;
    }, []);
    mockPaused = p.paused;
    return null;
  },
}));
const mockCheckIn = jest.fn();
const mockAddNonMember = jest.fn();
jest.mock('@/data/events', () => ({
  checkIn: (...a: unknown[]) => mockCheckIn(...a),
  addNonMember: (...a: unknown[]) => mockAddNonMember(...a),
  useAttendance: () => ({ members: [], nonMemberCount: 3 }),
}));
jest.mock('@/data/photos', () => ({ photoDownloadUrl: jest.fn(async (p: string) => `https://img/${p}`) }));
jest.mock('@/auth/useSession', () => ({ useSession: () => ({ status: 'signed-in', user: null, uid: 'exec1' }) }));

const alice = { uid: 'alice', name: 'Alice Wu', photoPath: 'photos/alice/1.jpg' };

beforeEach(() => {
  jest.useFakeTimers();
  resetTimedOutCheckIns();
  mockFocused = true;
  (photoDownloadUrl as jest.Mock).mockImplementation(async (p: string) => `https://img/${p}`);
  mockCheckIn.mockReset();
  mockAddNonMember.mockReset().mockResolvedValue(undefined);
});
afterEach(() => jest.useRealTimers());

const scan = async (text: string) => {
  // Not returned: act would wait for a check-in that never settles.
  await act(async () => {
    mockOnScan(text);
  });
};
const advance = async (ms: number) => {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
};
const photoLoaded = async (name: string) => {
  await act(async () => fireEvent(screen.getByLabelText(`Photo of ${name}`), 'load'));
};
const styleOf = (el: { props: Record<string, any> }) => StyleSheet.flatten(el.props.style as never) as { backgroundColor?: string; color?: string };

test('a member shows green, name, Member price, photo; scanner pauses then resumes', async () => {
  mockCheckIn.mockResolvedValue({ outcome: 'member', member: alice });
  await render(<EventScan />);
  await scan('acac:m:alice');
  expect(mockCheckIn).toHaveBeenCalledWith('ev1', 'alice', 'exec1');
  expect(screen.getByText('Alice Wu')).toBeTruthy();
  expect(screen.getByText('Member price')).toBeTruthy();
  expect(screen.getByLabelText('Photo of Alice Wu')).toBeTruthy();
  expect(mockPaused).toBe(true);
  await photoLoaded('Alice Wu');
  await advance(2100);
  expect(screen.queryByText('Member price')).toBeNull();
  expect(mockPaused).toBe(false);
});

test('not-member shows amber regular price; no photo placeholder', async () => {
  mockCheckIn.mockResolvedValue({ outcome: 'not-member', member: { uid: 'bob', name: 'Bob', photoPath: null } });
  await render(<EventScan />);
  await scan('acac:m:bob');
  expect(screen.getByText('Not a member: regular price')).toBeTruthy();
  expect(screen.getByText('Bob')).toBeTruthy();
  expect(screen.getByText('No photo')).toBeTruthy();
});

test('duplicate shows the first scan time in Toronto time', async () => {
  mockCheckIn.mockResolvedValue({ outcome: 'duplicate', member: alice, firstScannedAt: new Date('2026-09-10T23:05:00Z') });
  await render(<EventScan />);
  await scan('acac:m:alice');
  expect(screen.getByText('Already checked in at 19:05')).toBeTruthy();
});

test('tapping the result dismisses it early', async () => {
  mockCheckIn.mockResolvedValue({ outcome: 'member', member: alice });
  await render(<EventScan />);
  await scan('acac:m:alice');
  await fireEvent.press(screen.getByLabelText('Dismiss result'));
  expect(screen.queryByText('Member price')).toBeNull();
  expect(mockPaused).toBe(false);
});

test('a non-ACAC code shows Not an ACAC card and does not check in', async () => {
  await render(<EventScan />);
  await scan('https://example.com');
  expect(screen.getByText('Not an ACAC card')).toBeTruthy();
  expect(mockCheckIn).not.toHaveBeenCalled();
  await act(async () => {
    jest.advanceTimersByTime(2100);
  });
  expect(screen.queryByText('Not an ACAC card')).toBeNull();
});

test('two decodes at once check in only once', async () => {
  mockCheckIn.mockResolvedValue({ outcome: 'member', member: alice });
  await render(<EventScan />);
  await act(async () => {
    mockOnScan('acac:m:alice');
    mockOnScan('acac:m:alice');
  });
  expect(mockCheckIn).toHaveBeenCalledTimes(1);
});

test('an unknown member shows an error and resumes', async () => {
  mockCheckIn.mockRejectedValue(new Error('Unknown member'));
  await render(<EventScan />);
  await scan('acac:m:ghost');
  expect(screen.getByText('Unknown member')).toBeTruthy();
  await act(async () => {
    jest.advanceTimersByTime(2100);
  });
  expect(screen.queryByText('Unknown member')).toBeNull();
});

test('+1 non-member is always visible, shows the count, and debounces', async () => {
  await render(<EventScan />);
  const btn = screen.getByLabelText('+1 non-member');
  expect(screen.getByText('Non-members: 3')).toBeTruthy();
  await fireEvent.press(btn);
  await fireEvent.press(btn);
  expect(mockAddNonMember).toHaveBeenCalledTimes(1);
  await act(async () => {
    jest.advanceTimersByTime(600);
  });
  await fireEvent.press(screen.getByLabelText('+1 non-member'));
  expect(mockAddNonMember).toHaveBeenCalledTimes(2);
});

describe('photo loading and the hold', () => {
  test('shows Loading photo… while the URL resolves, not No photo', async () => {
    (photoDownloadUrl as jest.Mock).mockImplementation(() => new Promise(() => {}));
    mockCheckIn.mockResolvedValue({ outcome: 'member', member: alice });
    await render(<EventScan />);
    await scan('acac:m:alice');
    expect(screen.getByText('Loading photo…')).toBeTruthy();
    expect(screen.queryByText('No photo')).toBeNull();
  });

  test('keeps Loading photo… until the image itself has loaded', async () => {
    mockCheckIn.mockResolvedValue({ outcome: 'member', member: alice });
    await render(<EventScan />);
    await scan('acac:m:alice');
    expect(screen.getByText('Loading photo…')).toBeTruthy();
    await photoLoaded('Alice Wu');
    expect(screen.queryByText('Loading photo…')).toBeNull();
  });

  test('a photo that fails to resolve shows No photo and starts the 2 s hold', async () => {
    (photoDownloadUrl as jest.Mock).mockRejectedValue(new Error('offline'));
    mockCheckIn.mockResolvedValue({ outcome: 'member', member: alice });
    await render(<EventScan />);
    await scan('acac:m:alice');
    expect(screen.getByText('No photo')).toBeTruthy();
    await advance(2100);
    expect(screen.queryByText('Member price')).toBeNull();
  });

  test('an image that fails to load shows No photo', async () => {
    mockCheckIn.mockResolvedValue({ outcome: 'member', member: alice });
    await render(<EventScan />);
    await scan('acac:m:alice');
    await act(async () => fireEvent(screen.getByLabelText('Photo of Alice Wu'), 'error'));
    expect(screen.getByText('No photo')).toBeTruthy();
  });

  test('the 2 s hold waits for the photo to load', async () => {
    mockCheckIn.mockResolvedValue({ outcome: 'member', member: alice });
    await render(<EventScan />);
    await scan('acac:m:alice');
    await advance(3000);
    expect(screen.getByText('Member price')).toBeTruthy();
    await photoLoaded('Alice Wu');
    await advance(1900);
    expect(screen.getByText('Member price')).toBeTruthy();
    await advance(200);
    expect(screen.queryByText('Member price')).toBeNull();
  });

  test('the wait for the photo is capped at 4 s, then the 2 s hold', async () => {
    mockCheckIn.mockResolvedValue({ outcome: 'member', member: alice });
    await render(<EventScan />);
    await scan('acac:m:alice');
    await advance(5900);
    expect(screen.getByText('Member price')).toBeTruthy();
    await advance(200);
    expect(screen.queryByText('Member price')).toBeNull();
  });

  test('a member with no photo holds 2 s straight away', async () => {
    mockCheckIn.mockResolvedValue({ outcome: 'not-member', member: { uid: 'bob', name: 'Bob', photoPath: null } });
    await render(<EventScan />);
    await scan('acac:m:bob');
    await advance(2100);
    expect(screen.queryByText('Not a member: regular price')).toBeNull();
  });

  test('tapping still dismisses while the photo loads', async () => {
    mockCheckIn.mockResolvedValue({ outcome: 'member', member: alice });
    await render(<EventScan />);
    await scan('acac:m:alice');
    await fireEvent.press(screen.getByLabelText('Dismiss result'));
    expect(screen.queryByText('Member price')).toBeNull();
  });
});

describe('the same card still in view after the result', () => {
  const bob = { uid: 'bob', name: 'Bob', photoPath: null };
  const showAndDismiss = async (text: string) => {
    await scan(text);
    await fireEvent.press(screen.getByLabelText('Dismiss result'));
  };

  test('is ignored for 8 s, so it does not flip to Already checked in', async () => {
    mockCheckIn.mockResolvedValue({ outcome: 'member', member: alice });
    await render(<EventScan />);
    await showAndDismiss('acac:m:alice');
    mockCheckIn.mockResolvedValue({ outcome: 'duplicate', member: alice, firstScannedAt: new Date() });
    await advance(7000);
    await scan('acac:m:alice');
    expect(mockCheckIn).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Already checked in/)).toBeNull();
    expect(mockPaused).toBe(false);
  });

  test('is checked again after 8 s', async () => {
    mockCheckIn.mockResolvedValue({ outcome: 'member', member: alice });
    await render(<EventScan />);
    await showAndDismiss('acac:m:alice');
    mockCheckIn.mockResolvedValue({ outcome: 'duplicate', member: alice, firstScannedAt: new Date('2026-09-10T23:05:00Z') });
    await advance(8100);
    await scan('acac:m:alice');
    expect(mockCheckIn).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Already checked in at 19:05')).toBeTruthy();
  });

  test('a different card goes through straight away', async () => {
    mockCheckIn.mockResolvedValue({ outcome: 'member', member: alice });
    await render(<EventScan />);
    await showAndDismiss('acac:m:alice');
    mockCheckIn.mockResolvedValue({ outcome: 'not-member', member: bob });
    await scan('acac:m:bob');
    expect(mockCheckIn).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Not a member: regular price')).toBeTruthy();
  });

  test('a failed check-in can be retried straight away', async () => {
    mockCheckIn.mockRejectedValueOnce(new Error('network'));
    await render(<EventScan />);
    await showAndDismiss('acac:m:alice');
    mockCheckIn.mockResolvedValue({ outcome: 'member', member: alice });
    await scan('acac:m:alice');
    expect(mockCheckIn).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Member price')).toBeTruthy();
  });
});

describe('panel colours', () => {
  test('duplicate is a dark red clearly unlike the amber not-member panel, with white text', async () => {
    mockCheckIn.mockResolvedValue({ outcome: 'duplicate', member: alice, firstScannedAt: new Date('2026-09-10T23:05:00Z') });
    await render(<EventScan />);
    await scan('acac:m:alice');
    const dup = styleOf(screen.getByLabelText('Dismiss result')).backgroundColor;
    expect(dup).toBe(color.duplicate);
    expect(dup).not.toBe(color.notMember);
    expect(styleOf(screen.getByText('Already checked in at 19:05')).color).toBe(color.onDark);
    expect(styleOf(screen.getByText('Alice Wu')).color).toBe(color.onDark);
  });

  test('amber not-member keeps dark text; green member and red error use white text', async () => {
    mockCheckIn.mockResolvedValue({ outcome: 'not-member', member: { uid: 'bob', name: 'Bob', photoPath: null } });
    await render(<EventScan />);
    await scan('acac:m:bob');
    expect(styleOf(screen.getByLabelText('Dismiss result')).backgroundColor).toBe(color.notMember);
    expect(styleOf(screen.getByText('Not a member: regular price')).color).toBe(color.onAmber);
    await fireEvent.press(screen.getByLabelText('Dismiss result'));

    mockCheckIn.mockResolvedValue({ outcome: 'member', member: alice });
    await scan('acac:m:alice');
    expect(styleOf(screen.getByText('Member price')).color).toBe(color.onDark);
    await fireEvent.press(screen.getByLabelText('Dismiss result'));

    await scan('https://example.com');
    expect(styleOf(screen.getByLabelText('Dismiss result')).backgroundColor).toBe(color.bad);
    expect(styleOf(screen.getByText('Not an ACAC card')).color).toBe(color.onDark);
  });
});

const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};
const bob = { uid: 'bob', name: 'Bob', photoPath: null };
const TIMED_OUT = /took too long/;
const SOFT = /most likely by the scan that timed out/;

describe('a slow check-in', () => {
  const timeOut = async (text: string) => {
    mockCheckIn.mockImplementationOnce(() => new Promise(() => {}));
    await scan(text);
    await advance(10_100);
  };
  const duplicateNow = () => mockCheckIn.mockResolvedValue({ outcome: 'duplicate', member: alice, firstScannedAt: new Date() });

  test('shows Checking… with the scanner paused until the result arrives', async () => {
    const d = deferred<unknown>();
    mockCheckIn.mockReturnValue(d.promise);
    await render(<EventScan />);
    await scan('acac:m:alice');
    expect(screen.getByText('Checking…')).toBeTruthy();
    expect(mockPaused).toBe(true);
    await act(async () => d.resolve({ outcome: 'member', member: alice }));
    expect(screen.queryByText('Checking…')).toBeNull();
    expect(screen.getByText('Member price')).toBeTruthy();
  });

  test('gives up after 10 s with a message, then scanning works again', async () => {
    mockCheckIn.mockImplementationOnce(() => new Promise(() => {}));
    await render(<EventScan />);
    await scan('acac:m:alice');
    await advance(9_900);
    expect(screen.getByText('Checking…')).toBeTruthy();
    await advance(200);
    expect(screen.getByText(TIMED_OUT)).toBeTruthy();
    await advance(2100);
    expect(screen.queryByText(TIMED_OUT)).toBeNull();
    expect(mockPaused).toBe(false);
    mockCheckIn.mockResolvedValue({ outcome: 'not-member', member: bob });
    await scan('acac:m:bob');
    expect(screen.getByText('Not a member: regular price')).toBeTruthy();
  });

  test('a late result does not replace the next person on screen', async () => {
    const late = deferred<unknown>();
    mockCheckIn.mockReturnValueOnce(late.promise);
    await render(<EventScan />);
    await scan('acac:m:alice');
    await advance(10_100);
    await fireEvent.press(screen.getByLabelText('Dismiss result'));
    mockCheckIn.mockResolvedValue({ outcome: 'not-member', member: bob });
    await scan('acac:m:bob');
    await act(async () => late.resolve({ outcome: 'member', member: alice }));
    expect(screen.getByText('Bob')).toBeTruthy();
    expect(screen.queryByText('Alice Wu')).toBeNull();
  });

  test('rescanning someone whose check-in timed out does not accuse them of reusing a card', async () => {
    await render(<EventScan />);
    await timeOut('acac:m:alice');
    await fireEvent.press(screen.getByLabelText('Dismiss result'));
    duplicateNow();
    await scan('acac:m:alice');
    expect(screen.getByText('Member: check the photo')).toBeTruthy();
    expect(screen.getByText(SOFT)).toBeTruthy();
    expect(screen.queryByText(/Already checked in/)).toBeNull();
    expect(styleOf(screen.getByLabelText('Dismiss result')).backgroundColor).toBe(color.notMember); // not green: it could be a reuse
  });

  test('once that has been shown, the same card again is a real duplicate', async () => {
    await render(<EventScan />);
    await timeOut('acac:m:alice');
    await fireEvent.press(screen.getByLabelText('Dismiss result'));
    duplicateNow();
    await scan('acac:m:alice');
    await fireEvent.press(screen.getByLabelText('Dismiss result'));
    await advance(8100);
    await scan('acac:m:alice');
    expect(screen.getByText(/Already checked in at/)).toBeTruthy();
    expect(screen.queryByText(SOFT)).toBeNull();
  });

  test('a card first scanned well before the timeout is still a duplicate', async () => {
    await render(<EventScan />);
    await timeOut('acac:m:alice');
    await fireEvent.press(screen.getByLabelText('Dismiss result'));
    mockCheckIn.mockResolvedValue({ outcome: 'duplicate', member: alice, firstScannedAt: new Date(Date.now() - 30 * 60_000) });
    await scan('acac:m:alice');
    expect(screen.getByText(/Already checked in at/)).toBeTruthy();
  });

  test('the timeout is remembered after leaving the scanner and coming back', async () => {
    const view = await render(<EventScan />);
    await timeOut('acac:m:alice');
    await view.unmount();
    await render(<EventScan />);
    duplicateNow();
    await scan('acac:m:alice');
    expect(screen.getByText(SOFT)).toBeTruthy();
  });

  test('a result that lands after the exec left was never seen, so a rescan is not a duplicate', async () => {
    const d = deferred<unknown>();
    mockCheckIn.mockReturnValueOnce(d.promise);
    const view = await render(<EventScan />);
    await scan('acac:m:alice');
    await view.unmount();
    await act(async () => d.resolve({ outcome: 'member', member: alice }));
    await render(<EventScan />);
    duplicateNow();
    await scan('acac:m:alice');
    expect(screen.getByText(SOFT)).toBeTruthy();
  });
});

test('a failed +1 says so, and the message clears on the next tap', async () => {
  mockAddNonMember.mockRejectedValueOnce(new Error('denied'));
  await render(<EventScan />);
  await fireEvent.press(screen.getByLabelText('+1 non-member'));
  expect(screen.getByText('Could not add the non-member. Try again.')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('+1 non-member'));
  expect(mockAddNonMember).toHaveBeenCalledTimes(2);
  expect(screen.queryByText('Could not add the non-member. Try again.')).toBeNull();
});

test.each([
  ['permission', /Camera access is blocked/],
  ['camera', /Could not start the camera/],
] as const)('a %s problem shows a message, and Retry mounts a fresh scanner', async (problem, message) => {
  await render(<EventScan />);
  const before = mockMounts;
  await act(async () => mockOnError(problem));
  expect(screen.getByText(message)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Retry'));
  expect(screen.queryByText(message)).toBeNull();
  expect(mockMounts).toBe(before + 1);
});
