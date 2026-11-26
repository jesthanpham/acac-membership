import { getDoc, getDocs, writeBatch } from 'firebase/firestore';
import { approvePhoto, getMembership, markPaid, searchMembers, setRole } from '../memberships';

const mockBatch = { set: jest.fn(), update: jest.fn(), commit: jest.fn(async () => {}) };
jest.mock('firebase/functions', () => ({ httpsCallable: jest.fn() }));
jest.mock('firebase/firestore', () => ({
  collection: jest.fn((_d: unknown, p: string) => ({ path: p })),
  doc: jest.fn((_d: unknown, ...p: string[]) => ({ path: p.join('/') })),
  getDoc: jest.fn(),
  getDocs: jest.fn(),
  onSnapshot: jest.fn(),
  orderBy: jest.fn((f: string) => ({ orderBy: f })),
  startAt: jest.fn((v: string) => ({ startAt: v })),
  endAt: jest.fn((v: string) => ({ endAt: v })),
  limit: jest.fn((n: number) => ({ limit: n })),
  query: jest.fn((c: unknown, ...rest: unknown[]) => ({ c, rest })),
  where: jest.fn(),
  serverTimestamp: jest.fn(() => 'TS'),
  updateDoc: jest.fn(async () => {}),
  writeBatch: jest.fn(() => mockBatch),
}));
jest.mock('../../firebase', () => ({ db: {}, functions: {} }));

const userSnap = (data: object | null) => ({ exists: () => data !== null, data: () => data });
beforeEach(() => jest.clearAllMocks());

describe('markPaid', () => {
  it('writes the membership and approves a pending photo in one batch', async () => {
    (getDoc as jest.Mock).mockResolvedValue(userSnap({ photoPath: null, pendingPhotoPath: 'photos/u1/1.jpg' }));
    await markPaid('u1', 'cash', 'exec1');
    const [ref, data] = mockBatch.set.mock.calls[0];
    expect(ref.path).toMatch(/^memberships\/\d{4}-\d{2}_u1$/);
    expect(data).toMatchObject({ uid: 'u1', method: 'cash', markedBy: 'exec1', paidAt: 'TS' });
    expect(mockBatch.update).toHaveBeenCalledWith({ path: 'users/u1' }, { photoPath: 'photos/u1/1.jpg', pendingPhotoPath: null });
    expect(mockBatch.commit).toHaveBeenCalledTimes(1);
  });
  it('records payment but leaves a foreign pending photo alone', async () => {
    (getDoc as jest.Mock).mockResolvedValue(userSnap({ pendingPhotoPath: 'photos/other/1.jpg' }));
    await markPaid('u1', 'etransfer', 'exec1');
    expect(mockBatch.set).toHaveBeenCalledTimes(1);
    expect(mockBatch.update).not.toHaveBeenCalled();
    expect(mockBatch.commit).toHaveBeenCalled();
  });
  it('skips photo handling when none is pending', async () => {
    (getDoc as jest.Mock).mockResolvedValue(userSnap({ pendingPhotoPath: null }));
    await markPaid('u1', 'cash', 'exec1');
    expect(mockBatch.update).not.toHaveBeenCalled();
  });
});

describe('approvePhoto', () => {
  it('throws for a path outside the member folder', async () => {
    (getDoc as jest.Mock).mockResolvedValue(userSnap({ pendingPhotoPath: 'photos/x/1.jpg' }));
    await expect(approvePhoto('u1')).rejects.toThrow('Photo path does not belong to this member');
    expect(writeBatch).not.toHaveBeenCalled();
  });
});

describe('searchMembers', () => {
  const snap = (rows: [string, object][]) => ({ docs: rows.map(([id, d]) => ({ id, data: () => d })) });
  it('returns [] for an empty query without reading', async () => {
    expect(await searchMembers('   ')).toEqual([]);
    expect(getDocs).not.toHaveBeenCalled();
  });
  it('merges, dedupes and sorts by name', async () => {
    (getDocs as jest.Mock)
      .mockResolvedValueOnce(snap([['b', { name: 'Bo', searchName: 'bo' }], ['a', { name: 'Al', searchName: 'al' }]]))
      .mockResolvedValueOnce(snap([['a', { name: 'Al', searchName: 'al' }], ['c', { name: 'Cy', searchName: 'cy' }]]));
    const res = await searchMembers(' A ');
    expect(res.map((r) => r.uid)).toEqual(['a', 'b', 'c']);
  });
});

describe('getMembership', () => {
  it('returns null when missing', async () => {
    (getDoc as jest.Mock).mockResolvedValue(userSnap(null));
    expect(await getMembership('u1', '2026-27')).toBeNull();
  });
});

test('setRole updates the role', async () => {
  const { updateDoc } = jest.requireMock('firebase/firestore');
  await setRole('u1', 'exec');
  expect(updateDoc).toHaveBeenCalledWith({ path: 'users/u1' }, { role: 'exec' });
});
