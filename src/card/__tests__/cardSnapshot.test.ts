import { installFakeStorage } from './fakeStorage';
import {
  clearSnapshot, loadSnapshot, mergeSnapshot, saveSnapshot, SNAPSHOT_CLOCK_SLACK_MS, SNAPSHOT_MAX_AGE_MS, snapshotState, type CardSnapshot,
} from '../cardSnapshot';

const snap: CardSnapshot = {
  name: 'Jesthan Pham',
  status: 'active',
  year: '2026-27',
  memberNo: 142,
  photoPath: 'photos/u1/1.jpg',
  photoDataUrl: 'data:image/jpeg;base64,AAA',
  qrValue: 'acac:m:u1',
  offsetMs: 1234,
  savedAt: 1000,
  exec: false,
  owner: false,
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

test('a snapshot saved before member numbers existed still loads, with none', () => {
  const { memberNo: _, ...old } = snap;
  localStorage.setItem('acac.card.v1', JSON.stringify(old));
  expect(loadSnapshot()).toEqual({ ...snap, memberNo: null });
});

test('a snapshot goes stale after 7 days, or when the clock was turned back', () => {
  const savedAt = Date.parse('2026-10-15T16:00:00Z');
  const at = (ms: number) => snapshotState({ savedAt }, savedAt + ms);
  expect(at(0)).toBe('fresh');
  expect(at(SNAPSHOT_MAX_AGE_MS)).toBe('fresh');
  expect(at(SNAPSHOT_MAX_AGE_MS + 1)).toBe('stale');
  expect(at(-SNAPSHOT_CLOCK_SLACK_MS)).toBe('fresh');
  expect(at(-SNAPSHOT_CLOCK_SLACK_MS - 1)).toBe('stale');
});

test('a snapshot with no usable save time is stale', () => {
  localStorage.setItem('acac.card.v1', JSON.stringify({ ...snap, savedAt: null }));
  expect(snapshotState(loadSnapshot()!, Date.parse('2026-10-15T16:00:00Z'))).toBe('stale');
  expect(snapshotState({ savedAt: NaN }, 0)).toBe('stale');
});

describe('a photo already saved', () => {
  const noBytes = { ...snap, savedAt: 2000, photoDataUrl: null };
  test('survives a save made before the photo has loaded again', () => {
    saveSnapshot(snap);
    saveSnapshot(noBytes);
    expect(loadSnapshot()).toEqual({ ...noBytes, photoDataUrl: snap.photoDataUrl });
  });
  test('is not kept for another photo, no photo, or another member', () => {
    for (const next of [{ ...noBytes, photoPath: 'photos/u1/2.jpg' }, { ...noBytes, photoPath: null }, { ...noBytes, qrValue: 'acac:m:u2' }]) {
      expect(mergeSnapshot(snap, next)).toEqual(next);
    }
    expect(mergeSnapshot(null, noBytes)).toEqual(noBytes);
  });
  test('is replaced by newly loaded bytes', () => {
    const next = { ...snap, photoDataUrl: 'data:image/jpeg;base64,BBB' };
    expect(mergeSnapshot(snap, next)).toEqual(next);
  });
});
