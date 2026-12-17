import { act, renderHook } from '@testing-library/react-native';
import { onSnapshot } from 'firebase/firestore';
import { useEvents } from '../events';

jest.mock('../../firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
  collection: jest.fn(),
  onSnapshot: jest.fn(),
  orderBy: jest.fn(),
  query: jest.fn(),
}));

type Listener = [unknown, (snap: unknown) => void, (e: Error) => void];
const listener = () => (onSnapshot as jest.Mock).mock.calls[0] as Listener;

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  (onSnapshot as jest.Mock).mockReturnValue(() => {});
});

test('useEvents starts not loaded, then lists the snapshot', async () => {
  const { result } = await renderHook(() => useEvents());
  expect(result.current).toEqual({ events: [], loaded: false, error: false });
  await act(async () => {
    listener()[1]({ docs: [{ id: 'e1', data: () => ({ name: 'Night', date: '2026-10-01' }) }] });
  });
  expect(result.current).toEqual({ events: [{ id: 'e1', name: 'Night', date: '2026-10-01' }], loaded: true, error: false });
});

test('useEvents reports an error when the listener fails, so the screen does not claim there are no events', async () => {
  const { result } = await renderHook(() => useEvents());
  await act(async () => {
    listener()[2](new Error('unavailable'));
  });
  expect(result.current).toEqual({ events: [], loaded: true, error: true });
});
