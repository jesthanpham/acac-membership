import { installFakeStorage } from './fakeStorage';
import { clearSnapshot, loadSnapshot, saveSnapshot, type CardSnapshot } from '../cardSnapshot';

const snap: CardSnapshot = {
  name: 'Jesthan Pham',
  status: 'active',
  year: '2026-27',
  photoPath: 'photos/u1/1.jpg',
  photoDataUrl: 'data:image/jpeg;base64,AAA',
  qrValue: 'acac:m:u1',
  offsetMs: 1234,
  savedAt: 1000,
  exec: false,
};

const storage = installFakeStorage();
afterEach(() => {
  jest.restoreAllMocks();
  storage.clear();
});

test('round-trips', () => {
  saveSnapshot(snap);
  expect(loadSnapshot()).toEqual(snap);
});

test('returns null when nothing is saved', () => {
  expect(loadSnapshot()).toBeNull();
});

test('returns null when storage throws', () => {
  jest.spyOn(storage, 'getItem').mockImplementation(() => {
    throw new Error('denied');
  });
  expect(loadSnapshot()).toBeNull();
});

test('save does not throw when storage throws', () => {
  jest.spyOn(storage, 'setItem').mockImplementation(() => {
    throw new Error('quota');
  });
  expect(() => saveSnapshot(snap)).not.toThrow();
});

test('returns null for corrupt data', () => {
  localStorage.setItem('acac.card.v1', '{nope');
  expect(loadSnapshot()).toBeNull();
});

test('clearSnapshot removes it', () => {
  saveSnapshot(snap);
  clearSnapshot();
  expect(loadSnapshot()).toBeNull();
});

test('remembers whether the card belongs to an exec; older snapshots load as not exec', () => {
  saveSnapshot({ ...snap, exec: true });
  expect(loadSnapshot()?.exec).toBe(true);
  localStorage.setItem('acac.card.v1', JSON.stringify(snap));
  expect(loadSnapshot()?.exec).toBe(false);
});
