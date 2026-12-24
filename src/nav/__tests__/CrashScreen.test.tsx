import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { signOutNow } from '@/auth/useSession';
import { fakeBrowser } from '@/pwa/__tests__/fakeBrowser';
import { RELOADED_KEY } from '@/pwa/chunkRecovery';
import { CrashScreen } from '../CrashScreen';

let mockReloads = 0;
jest.mock('@/auth/useSession', () => ({ signOutNow: jest.fn(async () => undefined) }));
jest.mock('@/pwa/updates', () => ({ applyUpdate: () => void mockReloads++ }));

let browser: ReturnType<typeof fakeBrowser>;
beforeEach(() => {
  browser = fakeBrowser();
  mockReloads = 0;
});
afterEach(() => browser.restore());

const crash = (error: Error) => render(<CrashScreen error={error} retry={async () => undefined} />);
const press = (name: string) => act(async () => fireEvent.press(screen.getByRole('button', { name })));

test('Reload reloads the app', async () => {
  await crash(new Error('boom'));
  expect(screen.getByText('Something went wrong')).toBeTruthy();
  expect(mockReloads).toBe(0);
  await press('Reload');
  expect(mockReloads).toBe(1);
});

test('Sign out reloads only after the sign-out worked', async () => {
  await crash(new Error('boom'));
  jest.mocked(signOutNow).mockRejectedValueOnce(new Error('offline'));
  await press('Sign out');
  expect(screen.getByText("Couldn't sign out. Try again.")).toBeTruthy();
  expect(mockReloads).toBe(0);
  await press('Sign out');
  expect(mockReloads).toBe(1);
});

test('a screen file that still will not load blames the connection, and does not offer Sign out', async () => {
  sessionStorage.setItem(RELOADED_KEY, String(Date.now())); // the one automatic reload has just happened
  await crash(new Error('Loading module /_expo/a.js failed.'));
  expect(screen.getByText("Couldn't load this page")).toBeTruthy();
  expect(screen.getByText('Check your connection, then reload.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
  await press('Reload');
  expect(mockReloads).toBe(1);
});

test('a missing screen file reloads by itself, with no error shown', async () => {
  await crash(new Error('Loading module /_expo/a.js failed.'));
  expect(mockReloads).toBe(1);
  expect(screen.queryByText('Something went wrong')).toBeNull();
});
