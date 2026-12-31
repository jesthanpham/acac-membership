import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { photoObjectUrl } from '@/data/photos';
import { Target } from '@/pwa/__tests__/fakeBrowser';
import { resetTimedOutCheckIns } from '@/scan/timedOutCheckIns';
import { clearFocused, focused } from '@/ui/__tests__/focused';
import { color } from '@/ui/theme';
import { KEEP_MS, resetPhotos } from '@/ui/usePhotoUrl';
import EventScan from '../../../../app/(exec)/events/[id]/scan';

let mockOnScan: (t: string) => void = () => {};
let mockOnError: (p: 'permission' | 'camera') => void = () => {};
let mockMounts = 0;
let mockUnmounts = 0;
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: mockBack, canGoBack: () => true }),
  useIsFocused: () => true,
  useLocalSearchParams: () => ({ id: 'ev1' }),
}));
jest.mock('@/scan/QrScanner', () => ({
  QrScanner: (p: { onScan: (t: string) => void; onError: typeof mockOnError; }) => {
    mockOnScan = p.onScan;
    mockOnError = p.onError;
    jest.requireActual('react').useEffect(() => {
      mockMounts += 1;
      return () => {
        mockUnmounts += 1;
      };
    }, []);
    return null;
  },
}));
const mockCheckIn = jest.fn();
const mockAddNonMember = jest.fn();
type MockEvent = { event: { id: string; name: string } | null; nonMemberCount?: number; status: string; offline: boolean };
let mockEvent: MockEvent;
jest.mock('@/data/events', () => ({
  EVENT_MISSING: 'This event no longer exists',
  checkInAtDoor: (...a: unknown[]) => mockCheckIn(...a),
  addNonMember: (...a: unknown[]) => mockAddNonMember(...a),
  useEvent: () => mockEvent,
}));
const mockListMembers = jest.fn();
jest.mock('@/data/memberships', () => ({
  UNKNOWN_MEMBER: 'Unknown member',
  listMembers: (...a: unknown[]) => mockListMembers(...a),
}));
jest.mock('@/data/photos', () => ({ photoObjectUrl: jest.fn() }));
const mockRefreshCount = jest.fn();
jest.mock('@/scan/useCheckInCount', () => ({ useCheckInCount: () => ({ count: 12, refresh: mockRefreshCount }) }));
let mockUid: string | null;
let mockStatus = 'signed-in';
jest.mock('@/auth/useSession', () => ({ useSession: () => ({ status: mockStatus, user: null, uid: mockUid }) }));

const alice = { uid: 'alice', name: 'Alice Wu', photoPath: 'photos/alice/1.jpg' };
const bob = { uid: 'bob', name: 'Bob Tran', photoPath: null };
const member = { outcome: 'member', member: alice };
const notMember = { outcome: 'not-member', member: bob };
const duplicate = (over: object = {}) => ({ outcome: 'duplicate', member: alice, firstScannedAt: new Date(), scannedBy: 'exec1', ...over });

const store = new Map<string, string>();
const vibrate = jest.fn();
const realStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  resetTimedOutCheckIns();
  mockMounts = 0;
  mockUnmounts = 0;
  mockUid = 'exec1';
  mockStatus = 'signed-in';
  mockEvent = { event: { id: 'ev1', name: 'Lunar New Year' }, nonMemberCount: 3, status: 'ready', offline: false };
  resetPhotos();
  (photoObjectUrl as jest.Mock).mockReset().mockImplementation(async (p: string) => `blob:${p}`);
  URL.revokeObjectURL = jest.fn();
  mockCheckIn.mockReset();
  mockRefreshCount.mockReset();
  mockAddNonMember.mockReset().mockResolvedValue(4);
  mockListMembers.mockReset().mockResolvedValue([
    { ...alice, email: 'alice@example.com', paid: true },
    { ...bob, email: 'bob@example.com', paid: false },
  ]);
  store.clear();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
  });
  vibrate.mockReset();
  Object.defineProperty(globalThis.navigator, 'vibrate', { configurable: true, value: vibrate });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  if (realStorage) Object.defineProperty(globalThis, 'localStorage', realStorage);
  else delete (globalThis as { localStorage?: unknown }).localStorage;
});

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
const next = () => fireEvent.press(screen.getByLabelText('Scan next'));
/** The announced answer, which is also what is on screen. */
const alerts = () => screen.container.queryAll((el) => el.props.accessibilityRole === 'alert');
const answer = () => {
  expect(alerts()).toHaveLength(1);
  return within(alerts()[0]);
};
const photoLoads = () => fireEvent(screen.getByLabelText('Photo of Alice Wu'), 'load');
const never = () => new Promise(() => {});
const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => (resolve = res));
  return { promise, resolve };
};
const NO_ANSWER = "Couldn't check. Look at their card instead.";
const SAVED = 'Already saved. Member price if the photo matches.';

const panelColour = () => {
  let el = alerts()[0].parent;
  while (el && !(StyleSheet.flatten(el.props.style) as { backgroundColor?: string } | undefined)?.backgroundColor) el = el.parent;
  return (StyleSheet.flatten(el?.props.style) as { backgroundColor?: string }).backgroundColor;
};

describe('each answer', () => {
  const cases: [string, () => void, string, string | null][] = [
    ['a paid member', () => mockCheckIn.mockResolvedValue(member), 'Member price', 'Alice Wu'],
    [
      'a paid member with no photo',
      () => mockCheckIn.mockResolvedValue({ outcome: 'member-no-photo', member: bob }),
      'Paid, no approved photo. Check ID.',
      'Bob Tran',
    ],
    [
      'a second scan',
      () => mockCheckIn.mockResolvedValue(duplicate({ firstScannedAt: new Date('2026-09-10T23:42:00Z') })),
      'Already checked in at 7:42 pm',
      'Alice Wu',
    ],
    [
      'a second scan with no saved time',
      () => mockCheckIn.mockResolvedValue(duplicate({ firstScannedAt: undefined, scannedBy: 'exec2' })),
      'Already checked in',
      'Alice Wu',
    ],
    ['someone who has not paid', () => mockCheckIn.mockResolvedValue(notMember), 'Not paid: regular price', 'Bob Tran'],
    ['a card for nobody', () => mockCheckIn.mockRejectedValue(new Error('Unknown member')), 'Not an ACAC card', null],
    ['a failed check', () => mockCheckIn.mockRejectedValue(new Error('unavailable')), NO_ANSWER, null],
  ];

  test.each(cases)('%s is announced in words', async (_, arrange, words, name) => {
    arrange();
    await render(<EventScan />);
    await scan('acac:m:alice');
    expect(answer().getByText(words)).toBeTruthy();
    if (name) expect(answer().getByText(name)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Scan next' })).toBeTruthy();
  });

  test('a saved check-in says when, with the event and the counts around it', async () => {
    jest.setSystemTime(new Date('2026-12-18T00:42:00Z')); // 19:42 in Ottawa
    mockCheckIn.mockResolvedValue(member);
    await render(<EventScan />);
    await scan('acac:m:alice');
    expect(answer().getByText('Checked in 7:42 pm')).toBeTruthy();
    expect(screen.getByText('Lunar New Year')).toBeTruthy();
    expect(screen.getByText('Members: 12 · Non-members: 3')).toBeTruthy();
    await next();
    mockCheckIn.mockResolvedValue(notMember);
    await scan('acac:m:bob');
    expect(answer().getByText('No photo')).toBeTruthy();
    expect(screen.queryByText(/^Checked in/)).toBeNull();
  });

  test('member, no photo, duplicate, not paid and error all have their own colour', async () => {
    await render(<EventScan />);
    const seen: (string | undefined)[] = [];
    for (const i of [0, 1, 2, 4, 6]) {
      mockCheckIn.mockReset();
      cases[i][1]();
      await scan(`acac:m:person${i}`);
      seen.push(panelColour());
      await next();
    }
    expect(new Set(seen).size).toBe(5);
  });

  test('a code that is not ours is not looked up', async () => {
    await render(<EventScan />);
    await scan('https://example.com');
    expect(answer().getByText('Not an ACAC card')).toBeTruthy();
    expect(mockCheckIn).not.toHaveBeenCalled();
  });

  test('each answer feels different', async () => {
    await render(<EventScan />);
    mockCheckIn.mockResolvedValue(member);
    await scan('acac:m:alice');
    await next();
    mockCheckIn.mockResolvedValue(notMember);
    await scan('acac:m:bob');
    const [[ok], [notOk]] = vibrate.mock.calls;
    expect(ok).not.toEqual(notOk);
  });
});

describe('moving on to the next person', () => {
  test('a member clears by itself 1.5 s after their photo shows', async () => {
    mockCheckIn.mockResolvedValue(member);
    await render(<EventScan />);
    await scan('acac:m:alice');
    await photoLoads();
    await advance(1400);
    expect(screen.getByText('Member price')).toBeTruthy();
    await advance(200);
    expect(screen.queryByText('Member price')).toBeNull();
  });

  test('a slow photo holds the answer until it has been seen', async () => {
    const photo = deferred<string>();
    (photoObjectUrl as jest.Mock).mockReturnValue(photo.promise);
    mockCheckIn.mockResolvedValue(member);
    await render(<EventScan />);
    await scan('acac:m:alice');
    await advance(2000);
    expect(screen.getByText('Member price')).toBeTruthy();
    await act(async () => photo.resolve('blob:alice'));
    await photoLoads();
    await advance(1400);
    expect(screen.getByText('Member price')).toBeTruthy();
    await advance(200);
    expect(screen.queryByText('Member price')).toBeNull();
  });

  const PHOTO_FAILED = "Photo didn't load. Check ID.";
  const expectGreen = () => {
    expect(answer().getByText('Member price')).toBeTruthy();
    expect(panelColour()).toBe(color.success);
  };
  const expectAmber = () => {
    expect(answer().getByText(PHOTO_FAILED)).toBeTruthy();
    expect(screen.queryByText('Member price')).toBeNull();
    expect(panelColour()).toBe(color.warningField);
    expect(answer().getByText('Alice Wu')).toBeTruthy();
    expect(answer().getByText(/^Checked in /)).toBeTruthy();
  };
  /** One check-in, saved, and the signal played once: changing to amber is not a second answer. */
  const expectOneScan = () => {
    expect(mockCheckIn).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledTimes(1);
  };
  const scanAlice = async () => {
    mockCheckIn.mockResolvedValue(member);
    await render(<EventScan />);
    await scan('acac:m:alice');
  };

  test('a photo that loads at 3.9 s still shows for the full 1.5 s', async () => {
    await scanAlice();
    await advance(3900);
    await photoLoads();
    await advance(1400);
    expectGreen();
    await advance(200);
    expect(alerts()).toHaveLength(0);
    expectOneScan();
  });

  test('a photo that never comes turns amber at 4 s and waits for a tap', async () => {
    (photoObjectUrl as jest.Mock).mockReturnValue(never());
    await scanAlice();
    await advance(3900);
    expectGreen();
    await advance(200);
    expectAmber();
    await advance(60_000);
    expectAmber();
    expectOneScan();
    await next();
    expect(alerts()).toHaveLength(0);
  });

  test('a photo that loads at 10 s is shown, on amber, and still waits for a tap', async () => {
    await scanAlice();
    const image = screen.getByLabelText('Photo of Alice Wu');
    await advance(10_000);
    expectAmber();
    await photoLoads();
    // The same picture, not downloaded again, and no longer hidden.
    expect(screen.getByLabelText('Photo of Alice Wu')).toBe(image);
    expect(StyleSheet.flatten(image.props.style)).not.toMatchObject({ opacity: 0 });
    expect(photoObjectUrl).toHaveBeenCalledTimes(1);
    await advance(60_000);
    expectAmber();
    expectOneScan();
    await next();
    expect(alerts()).toHaveLength(0);
  });

  test('a photo still downloading at 4 s appears on the amber screen when it arrives', async () => {
    const photo = deferred<string>();
    (photoObjectUrl as jest.Mock).mockReturnValue(photo.promise);
    await scanAlice();
    await advance(10_000);
    await act(async () => photo.resolve('blob:alice'));
    await photoLoads();
    await advance(60_000);
    expectAmber();
    expectOneScan();
  });

  test.each([
    ['could not be downloaded', async () => {}],
    ['could not be drawn', async () => fireEvent(screen.getByLabelText('Photo of Alice Wu'), 'error')],
  ])('a photo that %s turns amber at once and waits for a tap', async (how, fail) => {
    if (how === 'could not be downloaded') (photoObjectUrl as jest.Mock).mockRejectedValue(new Error('offline'));
    await scanAlice();
    await fail();
    expectAmber();
    expect(screen.getByText("Photo didn't load")).toBeTruthy();
    await advance(60_000);
    expectAmber();
    expectOneScan();
    await next();
    expect(alerts()).toHaveLength(0);
  });

  test('a member with no photo to compare is not cleared by itself', async () => {
    mockCheckIn.mockResolvedValue({ outcome: 'member', member: { ...alice, photoPath: null } });
    await render(<EventScan />);
    await scan('acac:m:alice');
    await advance(60_000);
    expectGreen();
  });

  test.each([
    ['before the photo', async () => {}],
    ['while the photo is held', photoLoads],
    ['on amber', async () => advance(5000)],
  ])('a tap %s moves on at once', async (_, arrange) => {
    await scanAlice();
    await arrange();
    await next();
    expect(alerts()).toHaveLength(0);
  });

  describe("the person before doesn't touch the next one", () => {
    const carol = { uid: 'carol', name: 'Carol Li', photoPath: 'photos/carol/1.jpg' };
    const scanCarol = async () => {
      mockCheckIn.mockResolvedValue({ outcome: 'member', member: carol });
      await scan('acac:m:carol');
    };
    const expectCarolGreen = () => {
      expectGreen();
      expect(answer().getByText('Carol Li')).toBeTruthy();
    };

    test('their 1.5 s hold', async () => {
      await scanAlice();
      await photoLoads();
      await advance(500);
      await next();
      await scanCarol();
      await advance(1100);
      expectCarolGreen();
    });

    test('their 4 s wait', async () => {
      (photoObjectUrl as jest.Mock).mockReturnValue(never());
      await scanAlice();
      await advance(3000);
      await next();
      await scanCarol();
      await advance(1100);
      expectCarolGreen();
      await advance(2800);
      expectCarolGreen();
      await advance(200);
      expect(answer().getByText(PHOTO_FAILED)).toBeTruthy();
    });

    test('their photo arriving late', async () => {
      const photo = deferred<string>();
      (photoObjectUrl as jest.Mock).mockReturnValueOnce(photo.promise).mockReturnValue(never());
      await scanAlice();
      await next();
      await scanCarol();
      await act(async () => photo.resolve('blob:alice'));
      expect(screen.queryByLabelText('Photo of Alice Wu')).toBeNull();
      await advance(2000);
      expectCarolGreen();
    });
  });

  test('the answer takes focus, so Enter moves on, and what is behind it is out of reach', async () => {
    const reachable = () => screen.container.queryAll((el) => el.props.inert === true).length === 0;
    mockCheckIn.mockResolvedValue(notMember);
    await render(<EventScan />);
    clearFocused();
    expect(reachable()).toBe(true);
    await scan('acac:m:bob');
    expect(focused()).toEqual(['Scan next']);
    expect(reachable()).toBe(false);
    await next();
    expect(reachable()).toBe(true);
  });

  test('Escape moves on, and the keyboard is back where it was', async () => {
    class MockElement {
      focus = jest.fn();
    }
    const g = globalThis as Record<string, unknown>;
    const saved = ['document', 'HTMLElement'].map((k) => [k, Object.getOwnPropertyDescriptor(g, k)] as const);
    const page = Object.assign(new Target(), { activeElement: new MockElement(), body: new MockElement() });
    Object.defineProperty(g, 'document', { configurable: true, value: page });
    Object.defineProperty(g, 'HTMLElement', { configurable: true, value: MockElement });
    try {
      mockCheckIn.mockResolvedValue(notMember);
      const view = await render(<EventScan />);
      await scan('acac:m:bob');
      expect(page.activeElement.focus).not.toHaveBeenCalled();
      await act(async () => page.emit('keydown', { key: 'Escape' }));
      expect(alerts()).toHaveLength(0);
      expect(page.activeElement.focus).toHaveBeenCalledTimes(1);
      await view.unmount();
    } finally {
      saved.forEach(([k, d]) => (d ? Object.defineProperty(g, k, d) : delete g[k]));
    }
  });

  test.each([
    ['no photo', { outcome: 'member-no-photo', member: bob }],
    ['duplicate', duplicate()],
    ['not paid', notMember],
    ['error', new Error('unavailable')],
  ])('%s stays until tapped', async (_, res) => {
    if (res instanceof Error) mockCheckIn.mockRejectedValue(res);
    else mockCheckIn.mockResolvedValue(res);
    await render(<EventScan />);
    await scan('acac:m:alice');
    await advance(60_000);
    expect(alerts()).toHaveLength(1);
    expect(screen.getByText('Tap to scan next', { includeHiddenElements: true })).toBeTruthy();
    await next();
    expect(alerts()).toHaveLength(0);
  });

  test('the camera keeps running from one person to the next', async () => {
    await render(<EventScan />);
    mockCheckIn.mockResolvedValue(member);
    await scan('acac:m:alice');
    await photoLoads();
    await advance(1600);
    mockCheckIn.mockResolvedValue(notMember);
    await scan('acac:m:bob');
    await next();
    expect(mockCheckIn).toHaveBeenCalledTimes(2);
    expect([mockMounts, mockUnmounts]).toEqual([1, 0]);
  });

  test('codes read while an answer is showing are ignored', async () => {
    mockCheckIn.mockResolvedValue(notMember);
    await render(<EventScan />);
    await scan('acac:m:bob');
    await scan('acac:m:alice');
    expect(mockCheckIn).toHaveBeenCalledTimes(1);
    expect(answer().getByText('Bob Tran')).toBeTruthy();
  });

  test('two reads at once check in only once', async () => {
    mockCheckIn.mockResolvedValue(member);
    await render(<EventScan />);
    await act(async () => {
      mockOnScan('acac:m:alice');
      mockOnScan('acac:m:alice');
    });
    expect(mockCheckIn).toHaveBeenCalledTimes(1);
  });

  test('a card is ignored while it stays in view, and read again 8 s after it left', async () => {
    mockCheckIn.mockResolvedValue(member);
    await render(<EventScan />);
    await scan('acac:m:alice');
    await next();
    mockCheckIn.mockResolvedValue(duplicate());
    await advance(7000);
    await scan('acac:m:alice');
    expect(alerts()).toHaveLength(0);
    await advance(7000);
    await scan('acac:m:alice');
    expect(alerts()).toHaveLength(0);
    await advance(8100);
    await scan('acac:m:alice');
    expect(screen.getByText(/^Already checked in at/)).toBeTruthy();
  });

  test('a failed check can be scanned again straight away', async () => {
    mockCheckIn.mockRejectedValueOnce(new Error('network'));
    await render(<EventScan />);
    await scan('acac:m:alice');
    await next();
    mockCheckIn.mockResolvedValue(member);
    await scan('acac:m:alice');
    expect(screen.getByText('Member price')).toBeTruthy();
  });
});

describe('the photo', () => {
  test('does not hold up the answer, and appears when it arrives', async () => {
    const photo = deferred<string>();
    (photoObjectUrl as jest.Mock).mockReturnValue(photo.promise);
    mockCheckIn.mockResolvedValue(duplicate());
    await render(<EventScan />);
    await scan('acac:m:alice');
    expect(alerts()).toHaveLength(1);
    expect(screen.queryByLabelText('Photo of Alice Wu')).toBeNull();
    await act(async () => photo.resolve('blob:alice'));
    expect(screen.getByLabelText('Photo of Alice Wu').props.source).toEqual({ uri: 'blob:alice' });
  });

  test('is freed a while after the answer goes away', async () => {
    mockCheckIn.mockResolvedValue(member);
    await render(<EventScan />);
    await scan('acac:m:alice');
    await next();
    await advance(KEEP_MS);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:photos/alice/1.jpg');
  });
});

describe('a slow or refused check-in', () => {
  const timeOut = async (text: string) => {
    mockCheckIn.mockImplementationOnce(never);
    await scan(text);
    await advance(6100);
  };

  test('shows Checking…, then gives up after 6 s', async () => {
    mockCheckIn.mockImplementationOnce(never);
    await render(<EventScan />);
    await scan('acac:m:alice');
    await advance(5900);
    expect(screen.getByText('Checking…')).toBeTruthy();
    await advance(200);
    expect(answer().getByText(NO_ANSWER)).toBeTruthy();
    expect(screen.queryByText('Checking…')).toBeNull();
  });

  test('a late result does not replace the next person on screen', async () => {
    const late = deferred<unknown>();
    mockCheckIn.mockReturnValueOnce(late.promise);
    await render(<EventScan />);
    await scan('acac:m:alice');
    await advance(6100);
    await next();
    mockCheckIn.mockResolvedValue(notMember);
    await scan('acac:m:bob');
    await act(async () => late.resolve(member));
    expect(answer().getByText('Bob Tran')).toBeTruthy();
    expect(screen.queryByText('Alice Wu')).toBeNull();
  });

  test('scanning again after a timeout says it was already saved, once', async () => {
    await render(<EventScan />);
    await timeOut('acac:m:alice');
    await next();
    mockCheckIn.mockResolvedValue(duplicate());
    await scan('acac:m:alice');
    expect(answer().getByText(SAVED)).toBeTruthy();
    await next();
    await advance(8100);
    await scan('acac:m:alice');
    expect(screen.getByText(/^Already checked in at/)).toBeTruthy();
  });

  test('already saved, but with no photo to match, asks for ID', async () => {
    await render(<EventScan />);
    await timeOut('acac:m:bob');
    await next();
    mockCheckIn.mockResolvedValue(duplicate({ member: bob }));
    await scan('acac:m:bob');
    expect(answer().getByText('Paid, no approved photo. Check ID.')).toBeTruthy();
  });

  test.each([
    ['another exec', { scannedBy: 'exec2' }],
    ['this exec long before', { firstScannedAt: new Date(Date.now() - 24 * 3600_000) }],
  ])('after a timeout, a check-in made by %s is still a duplicate', async (_, over) => {
    await render(<EventScan />);
    await timeOut('acac:m:alice');
    await next();
    mockCheckIn.mockResolvedValue(duplicate(over));
    await scan('acac:m:alice');
    expect(screen.getByText(/^Already checked in at/)).toBeTruthy();
  });

  test('a result that lands after the exec left was never seen, so a rescan is not a duplicate', async () => {
    const d = deferred<unknown>();
    mockCheckIn.mockReturnValueOnce(d.promise);
    const view = await render(<EventScan />);
    await scan('acac:m:alice');
    await view.unmount();
    await act(async () => d.resolve(member));
    await render(<EventScan />);
    mockCheckIn.mockResolvedValue(duplicate());
    await scan('acac:m:alice');
    expect(screen.getByText(SAVED)).toBeTruthy();
  });

  const denied = () => Object.assign(new Error('denied'), { code: 'permission-denied' });

  test('losing a race with another exec shows their check-in, not an error', async () => {
    mockCheckIn.mockRejectedValueOnce(denied()).mockResolvedValueOnce(duplicate({ scannedBy: 'exec2' }));
    await render(<EventScan />);
    await scan('acac:m:alice');
    expect(screen.getByText(/^Already checked in at/)).toBeTruthy();
  });

  test('being refused twice is an error', async () => {
    mockCheckIn.mockRejectedValue(denied());
    await render(<EventScan />);
    await scan('acac:m:alice');
    expect(answer().getByText(NO_ANSWER)).toBeTruthy();
    expect(mockCheckIn).toHaveBeenCalledTimes(2);
  });
});

describe('check in by name', () => {
  const open = async () => {
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Check in by name' })));
  };

  test('finds the member and checks them in like a scan', async () => {
    mockCheckIn.mockResolvedValue(member);
    await render(<EventScan />);
    await open();
    await fireEvent.changeText(screen.getByLabelText('Name or email'), 'wu');
    expect(screen.queryByText('Bob Tran')).toBeNull();
    await act(async () => fireEvent.press(screen.getByText('Alice Wu')));
    expect(mockCheckIn).toHaveBeenCalledWith('ev1', 'alice', 'exec1');
    expect(answer().getByText('Member price')).toBeTruthy();
    expect(screen.queryByLabelText('Name or email')).toBeNull();
  });

  test('says who has paid in the row label too', async () => {
    await render(<EventScan />);
    await open();
    expect(screen.getByRole('button', { name: 'Check in Alice Wu, alice@example.com, Active' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Check in Bob Tran, bob@example.com, Not paid yet' })).toBeTruthy();
  });

  test('the search is empty again the next time', async () => {
    await render(<EventScan />);
    await open();
    await fireEvent.changeText(screen.getByLabelText('Name or email'), 'wu');
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    await open();
    expect(screen.getByLabelText('Name or email').props.value).toBe('');
    expect(screen.getByText('Bob Tran')).toBeTruthy();
  });

  test('is offered when the check timed out', async () => {
    mockCheckIn.mockImplementationOnce(never);
    await render(<EventScan />);
    await scan('acac:m:alice');
    await advance(6100);
    await open();
    expect(screen.getByText('Alice Wu')).toBeTruthy();
    expect(screen.queryByText(NO_ANSWER)).toBeNull();
  });

  test('nothing is scanned while searching', async () => {
    await render(<EventScan />);
    await open();
    await scan('acac:m:bob');
    expect(mockCheckIn).not.toHaveBeenCalled();
  });

  test('a list that does not load says so and can be tried again', async () => {
    mockListMembers.mockRejectedValueOnce(new Error('offline'));
    await render(<EventScan />);
    await open();
    expect(screen.getByText("Couldn't load the member list. Check your connection.")).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByLabelText('Try again')));
    expect(screen.getByText('Alice Wu')).toBeTruthy();
  });
});

describe('the counts', () => {
  test('shows the event and both counts', async () => {
    await render(<EventScan />);
    expect(screen.getByRole('header', { name: 'Lunar New Year' })).toBeTruthy();
    expect(screen.getByText('Members: 12')).toBeTruthy();
    expect(screen.getByText('Non-members: 3')).toBeTruthy();
  });

  test('offline says the counts may be old, and scanning stays open', async () => {
    mockEvent = { ...mockEvent, offline: true };
    await render(<EventScan />);
    expect(screen.getByText('No connection. The counts may be out of date.')).toBeTruthy();
    expect(mockMounts).toBe(1);
  });

  test('a new check-in updates the member count', async () => {
    mockCheckIn.mockResolvedValue(member);
    await render(<EventScan />);
    await scan('acac:m:alice');
    expect(mockRefreshCount).toHaveBeenCalled();
  });

  test('taps made while one is still saving are not lost: they are saved after it, one at a time and in order', async () => {
    const saving = deferred<number>();
    mockAddNonMember.mockReturnValueOnce(saving.promise);
    await render(<EventScan />);
    await fireEvent.press(screen.getByLabelText('+1 non-member'));
    await fireEvent.press(screen.getByLabelText('+1 non-member'));
    await fireEvent.press(screen.getByLabelText('−1 non-member'));
    expect(mockAddNonMember.mock.calls).toEqual([['ev1', 1]]);
    expect(screen.getByText('Saving 3 changes…')).toBeTruthy();
    // The count already shows where it will land, so a slow save doesn't invite a second tap for the same person.
    expect(screen.getByText('Non-members: 4')).toBeTruthy();
    await act(async () => saving.resolve(4));
    expect(mockAddNonMember.mock.calls).toEqual([['ev1', 1], ['ev1', 1], ['ev1', -1]]);
    expect(screen.queryByText(/^Saving/)).toBeNull();
  });

  test('when a save fails, the taps waiting behind it are dropped and the message says how many', async () => {
    let fail!: (e: Error) => void;
    mockAddNonMember.mockReturnValueOnce(new Promise<number>((_, reject) => (fail = reject)));
    await render(<EventScan />);
    await fireEvent.press(screen.getByLabelText('+1 non-member'));
    await fireEvent.press(screen.getByLabelText('+1 non-member'));
    await act(async () => fail(new Error('offline')));
    expect(mockAddNonMember).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Couldn't save your last 2 changes to the non-member count. Check the count and try again.")).toBeTruthy();
    expect(screen.getByText('Non-members: 3')).toBeTruthy();
    // The message stays while the next tap is on its way, and goes once that one is saved.
    const next = deferred<number>();
    mockAddNonMember.mockReturnValueOnce(next.promise);
    await fireEvent.press(screen.getByLabelText('+1 non-member'));
    expect(screen.getByText(/^Couldn't save your last 2 changes/)).toBeTruthy();
    await act(async () => next.resolve(4));
    expect(screen.queryByText(/^Couldn't save/)).toBeNull();
  });

  test('−1 cannot be queued past zero', async () => {
    mockEvent = { event: { id: 'ev1', name: 'Lunar New Year' }, nonMemberCount: 1, status: 'ready', offline: false };
    mockAddNonMember.mockReturnValueOnce(new Promise(() => {}));
    await render(<EventScan />);
    await fireEvent.press(screen.getByLabelText('−1 non-member'));
    await fireEvent.press(screen.getByLabelText('−1 non-member'));
    expect(screen.getByText('Saving 1 change…')).toBeTruthy();
  });

  test('an unknown count shows a dash, not a number, and +1 still works', async () => {
    mockEvent = { event: { id: 'ev1', name: 'Lunar New Year' }, status: 'ready', offline: false };
    await render(<EventScan />);
    expect(screen.getByText('Non-members: –')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('−1 non-member'));
    expect(mockAddNonMember).not.toHaveBeenCalled();
    await act(async () => fireEvent.press(screen.getByLabelText('+1 non-member')));
    expect(mockAddNonMember).toHaveBeenCalledWith('ev1', 1);
  });

  test('−1 is off at zero', async () => {
    mockEvent = { event: { id: 'ev1', name: 'Lunar New Year' }, nonMemberCount: 0, status: 'ready', offline: false };
    await render(<EventScan />);
    await fireEvent.press(screen.getByLabelText('−1 non-member'));
    expect(mockAddNonMember).not.toHaveBeenCalled();
  });

  test('a failed change says so, and the message clears on the next tap', async () => {
    mockAddNonMember.mockRejectedValueOnce(new Error('denied'));
    await render(<EventScan />);
    await act(async () => fireEvent.press(screen.getByLabelText('+1 non-member')));
    expect(screen.getByText("Couldn't add the non-member. Check the count and try again.")).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByLabelText('+1 non-member')));
    expect(screen.queryByText(/Couldn't add/)).toBeNull();
  });

  test('someone who has not paid can be counted from their result', async () => {
    mockCheckIn.mockResolvedValue(notMember);
    await render(<EventScan />);
    await scan('acac:m:bob');
    await act(async () => fireEvent.press(screen.getByRole('button', { name: '+1 non-member' })));
    expect(mockAddNonMember).toHaveBeenCalledWith('ev1', 1);
    expect(screen.queryByText('Not paid: regular price')).toBeNull();
  });
});

describe('when scanning is not possible', () => {
  test('an event that does not exist says so, with no scanner', async () => {
    mockEvent = { event: null, status: 'missing', offline: false };
    await render(<EventScan />);
    expect(screen.getByText("This event doesn't exist")).toBeTruthy();
    expect(mockMounts).toBe(0);
  });

  test('a reloaded page whose profile has not arrived yet scans straight away for a known exec, and says it is connecting otherwise', async () => {
    mockStatus = 'loading';
    const view = await render(<EventScan />);
    expect(mockMounts).toBe(1);
    await view.unmount();
    mockUid = null;
    await render(<EventScan />);
    expect(screen.getByText('Connecting…')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Back/ })).toBeTruthy();
    expect(screen.queryByText('Sign in again to check people in.')).toBeNull();
    expect(mockMounts).toBe(1);
  });

  test('without a signed-in exec there is no scanner', async () => {
    mockUid = null;
    await render(<EventScan />);
    expect(screen.getByText('Sign in again to check people in.')).toBeTruthy();
    expect(mockMounts).toBe(0);
  });

  test.each([
    ['permission', /Camera access is blocked/],
    ['camera', /Could not start the camera/],
  ] as const)('a %s problem shows a message, and Retry mounts a fresh scanner', async (problem, message) => {
    await render(<EventScan />);
    await act(async () => mockOnError(problem));
    expect(screen.getByText(message)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Retry'));
    expect(screen.queryByText(message)).toBeNull();
    expect(mockMounts).toBe(2);
  });
});

test('mute silences the answers and is remembered', async () => {
  mockCheckIn.mockResolvedValue(member);
  const view = await render(<EventScan />);
  await fireEvent.press(screen.getByLabelText('Mute'));
  await view.unmount();
  await render(<EventScan />);
  await scan('acac:m:alice');
  expect(screen.getByText('Member price')).toBeTruthy();
  expect(vibrate).not.toHaveBeenCalled();
  await next();
  await fireEvent.press(screen.getByLabelText('Unmute'));
  mockCheckIn.mockResolvedValue(notMember);
  await scan('acac:m:bob');
  expect(vibrate).toHaveBeenCalledTimes(1);
});
