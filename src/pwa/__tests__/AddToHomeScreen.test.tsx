import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { installFakeStorage } from '../../card/__tests__/fakeStorage';
import { AddToHomeScreen, DISMISS_KEY } from '../AddToHomeScreen';
import { startCapturingInstallPrompt } from '../installPrompt';

const IOS_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const IOS_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1';
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
const DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const DAY = 24 * 60 * 60 * 1000;

const storage = installFakeStorage();
let listeners: Record<string, ((e: any) => void)[]>;

function setBrowser(userAgent: string, standalone = false, nav: Record<string, unknown> = {}) {
  listeners = {};
  (globalThis as any).window = {
    navigator: { userAgent, standalone, ...nav },
    matchMedia: (q: string) => ({ matches: standalone && q.includes('standalone') }),
    addEventListener: (t: string, fn: (e: any) => void) => (listeners[t] ??= []).push(fn),
    removeEventListener: (t: string, fn: (e: any) => void) => {
      listeners[t] = (listeners[t] ?? []).filter((f) => f !== fn);
    },
  };
}

beforeEach(() => {
  jest.replaceProperty(Platform, 'OS', 'web');
  storage.clear();
});
afterEach(() => {
  jest.restoreAllMocks();
  delete (globalThis as any).window;
});

test('shows iOS instructions in Safari on iPhone', async () => {
  setBrowser(IOS_SAFARI);
  await render(<AddToHomeScreen />);
  expect(screen.getByText(/Share → Add to Home Screen/)).toBeTruthy();
});

test('shows nothing when already running from the home screen', async () => {
  setBrowser(IOS_SAFARI, true);
  await render(<AddToHomeScreen />);
  expect(screen.queryByText(/Add to Home Screen/)).toBeNull();
});

test('shows nothing on desktop or iOS Chrome with no install event', async () => {
  setBrowser(DESKTOP);
  const a = await render(<AddToHomeScreen />);
  expect(a.toJSON()).toBeNull();
  setBrowser(IOS_CHROME);
  const b = await render(<AddToHomeScreen />);
  expect(b.toJSON()).toBeNull();
});

test('Not now hides it and it stays hidden for 30 days', async () => {
  setBrowser(IOS_SAFARI);
  const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
  const first = await render(<AddToHomeScreen />);
  await fireEvent.press(screen.getByText('Not now'));
  expect(screen.queryByText(/Add to Home Screen/)).toBeNull();
  expect(storage.getItem(DISMISS_KEY)).toBe('1000000');
  await first.unmount();

  now.mockReturnValue(1_000_000 + 29 * DAY);
  const second = await render(<AddToHomeScreen />);
  expect(second.toJSON()).toBeNull();
  await second.unmount();

  now.mockReturnValue(1_000_000 + 31 * DAY);
  await render(<AddToHomeScreen />);
  expect(screen.getByText(/Share → Add to Home Screen/)).toBeTruthy();
});

test('still works when localStorage throws', async () => {
  setBrowser(IOS_SAFARI);
  (globalThis as any).localStorage = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
  };
  await render(<AddToHomeScreen />);
  await fireEvent.press(screen.getByText('Not now'));
  expect(screen.queryByText(/Add to Home Screen/)).toBeNull();
  installFakeStorage();
});

test('Android Chrome shows Install after beforeinstallprompt and prompts on press', async () => {
  setBrowser(ANDROID_CHROME);
  await render(<AddToHomeScreen />);
  expect(screen.queryByText('Install')).toBeNull();
  const event = { preventDefault: jest.fn(), prompt: jest.fn(async () => {}), userChoice: Promise.resolve({ outcome: 'accepted' }) };
  await act(async () => listeners.beforeinstallprompt.forEach((fn) => fn(event)));
  expect(event.preventDefault).toHaveBeenCalled();
  await act(async () => {
    await fireEvent.press(screen.getByText('Install'));
  });
  expect(event.prompt).toHaveBeenCalled();
  expect(screen.queryByText('Install')).toBeNull();
});

test('renders nothing off the web', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  setBrowser(IOS_SAFARI);
  const r = await render(<AddToHomeScreen />);
  expect(r.toJSON()).toBeNull();
});

test('an install prompt that fired before the component mounted still shows Install', async () => {
  setBrowser(ANDROID_CHROME);
  startCapturingInstallPrompt(); // app start
  const event = { preventDefault: jest.fn(), prompt: jest.fn(async () => {}) };
  listeners.beforeinstallprompt.forEach((fn) => fn(event));
  await render(<AddToHomeScreen />);
  expect(event.preventDefault).toHaveBeenCalled();
  expect(screen.getByText('Install')).toBeTruthy();
});

test('iPadOS Safari (reports as a Mac with touch) gets the iOS instructions', async () => {
  setBrowser(DESKTOP, false, { platform: 'MacIntel', maxTouchPoints: 5 });
  await render(<AddToHomeScreen />);
  expect(screen.getByText(/Share → Add to Home Screen/)).toBeTruthy();
});

test('a real Mac with no touch gets nothing', async () => {
  setBrowser(DESKTOP, false, { platform: 'MacIntel', maxTouchPoints: 0 });
  const r = await render(<AddToHomeScreen />);
  expect(r.toJSON()).toBeNull();
});
