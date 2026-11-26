import { getDoc, getDocs, runTransaction } from 'firebase/firestore';
import { approvePhoto, getMembership, markPaid, searchMembers, setRole } from '../memberships';

const mockTx = { get: jest.fn(), set: jest.fn(), update: jest.fn() };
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
  runTransaction: jest.fn(async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) => fn(mockTx)),
}));
jest.mock('../../firebase', () => ({ db: {}, functions: {} }));

const userSnap = (data: object | null) => ({ exists: () => data !== null, data: () => data });
beforeEach(() => jest.clearAllMocks());

describe('markPaid', () => {
  it('writes the membership and approves the pending photo the exec saw, in one transaction', async () => {
    mockTx.get.mockResolvedValue(userSnap({ photoPath: null, pendingPhotoPath: 'photos/u1/1.jpg' }));
    await markPaid('u1', 'cash', 'exec1', 'photos/u1/1.jpg');
    expect(runTransaction).toHaveBeenCalledTimes(1);
    expect(mockTx.get).toHaveBeenCalledWith({ path: 'users/u1' });
    const [ref, data] = mockTx.set.mock.calls[0];
    expect(ref.path).toMatch(/^memberships\/\d{4}-\d{2}_u1$/);
    expect(data).toMatchObject({ uid: 'u1', method: 'cash', markedBy: 'exec1', paidAt: 'TS' });
    expect(mockTx.update).toHaveBeenCalledWith({ path: 'users/u1' }, { photoPath: 'photos/u1/1.jpg', pendingPhotoPath: null });
  });
  it('records payment but leaves a foreign pending photo alone', async () => {
    mockTx.get.mockResolvedValue(userSnap({ pendingPhotoPath: 'photos/other/1.jpg' }));
    await markPaid('u1', 'etransfer', 'exec1', 'photos/other/1.jpg');
    expect(mockTx.set).toHaveBeenCalledTimes(1);
    expect(mockTx.update).not.toHaveBeenCalled();
  });
  it('skips photo handling when none is pending', async () => {
    mockTx.get.mockResolvedValue(userSnap({ pendingPhotoPath: null }));
    await markPaid('u1', 'cash', 'exec1', null);
    expect(mockTx.set).toHaveBeenCalledTimes(1);
    expect(mockTx.update).not.toHaveBeenCalled();
  });
  it.each([
    ['a different photo', 'photos/u1/2.jpg'],
    ['a photo where there was none', null],
  ])('aborts the whole payment when the pending photo is now %s', async (_n, seen) => {
    mockTx.get.mockResolvedValue(userSnap({ pendingPhotoPath: seen === null ? 'photos/u1/3.jpg' : 'photos/u1/1.jpg' }));
    await expect(markPaid('u1', 'cash', 'exec1', seen)).rejects.toThrow('Photo changed, check again');
    expect(mockTx.set).not.toHaveBeenCalled();
    expect(mockTx.update).not.toHaveBeenCalled();
  });
});

describe('approvePhoto', () => {
  it('approves the photo the exec saw', async () => {
    mockTx.get.mockResolvedValue(userSnap({ pendingPhotoPath: 'photos/u1/1.jpg' }));
    await approvePhoto('u1', 'photos/u1/1.jpg');
    expect(mockTx.update).toHaveBeenCalledWith({ path: 'users/u1' }, { photoPath: 'photos/u1/1.jpg', pendingPhotoPath: null });
  });
  it('throws for a path outside the member folder', async () => {
    mockTx.get.mockResolvedValue(userSnap({ pendingPhotoPath: 'photos/x/1.jpg' }));
    await expect(approvePhoto('u1', 'photos/x/1.jpg')).rejects.toThrow('Photo path does not belong to this member');
    expect(mockTx.update).not.toHaveBeenCalled();
  });
  it('aborts when the pending photo changed since the exec looked', async () => {
    mockTx.get.mockResolvedValue(userSnap({ pendingPhotoPath: 'photos/u1/2.jpg' }));
    await expect(approvePhoto('u1', 'photos/u1/1.jpg')).rejects.toThrow('Photo changed, check again');
    expect(mockTx.update).not.toHaveBeenCalled();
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
