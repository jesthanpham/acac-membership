import { getDoc, getDocs, query, runTransaction } from 'firebase/firestore';
import { approvePhoto, getMembership, listPayments, markPaid, PAYMENT_EXPORT_LIMIT, searchMembers, setRole } from '../memberships';

const mockTx = { get: jest.fn(), set: jest.fn(), update: jest.fn() };
jest.mock('firebase/functions', () => ({ httpsCallable: jest.fn() }));
jest.mock('firebase/firestore', () => ({
  collection: jest.fn((_d: unknown, p: string) => ({ path: p })),
  documentId: jest.fn(() => '__name__'),
  doc: jest.fn((_d: unknown, ...p: string[]) => ({ path: p.join('/') })),
  getDoc: jest.fn(),
  getDocs: jest.fn(),
  onSnapshot: jest.fn(),
  orderBy: jest.fn((f: string) => ({ orderBy: f })),
  startAt: jest.fn((v: string) => ({ startAt: v })),
  endAt: jest.fn((v: string) => ({ endAt: v })),
  limit: jest.fn((n: number) => ({ limit: n })),
  query: jest.fn((c: unknown, ...rest: unknown[]) => ({ c, rest })),
  where: jest.fn((f: string, op: string, v: unknown) => ({ where: [f, op, v] })),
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

describe('listPayments', () => {
  const ts = (iso: string) => ({ toDate: () => new Date(iso) });
  const ms = (uid: string, over: object = {}) => ({
    uid, year: '2026-27', method: 'cash', markedBy: 'exec1', paidAt: ts('2026-10-05T18:30:00Z'), ...over,
  });
  const docsOf = (items: [string, object][]) => ({ docs: items.map(([id, data]) => ({ id, data: () => data })) });
  const user = (name: string, email: string) => ({ name, email });
  /** First getDocs call is the memberships query, the rest are user lookups. */
  const setup = (memberships: object[], users: [string, object][]) => {
    (getDocs as jest.Mock).mockReset();
    (getDocs as jest.Mock)
      .mockResolvedValueOnce(docsOf(memberships.map((m, i) => [`m${i}`, m])))
      .mockResolvedValue(docsOf(users));
  };

  it('asks for one year with a read limit and joins names, emails and the recording exec', async () => {
    setup([ms('u1')], [['u1', user('Ann', 'ann@x.com')], ['exec1', user('Exec One', 'e@x.com')]]);
    const res = await listPayments('2026-27');
    expect(query).toHaveBeenNthCalledWith(1, { path: 'memberships' }, { where: ['year', '==', '2026-27'] }, { limit: PAYMENT_EXPORT_LIMIT + 1 });
    expect(res.truncated).toBe(false);
    expect(res.rows).toEqual([
      { name: 'Ann', email: 'ann@x.com', method: 'cash', paidAt: new Date('2026-10-05T18:30:00Z'), recordedBy: 'Exec One', year: '2026-27', note: '' },
    ]);
  });

  it('keeps an imported row with no recorder', async () => {
    setup([ms('u1', { method: 'imported', markedBy: null })], [['u1', user('Ann', 'ann@x.com')]]);
    const [row] = (await listPayments('2026-27')).rows;
    expect(row).toMatchObject({ method: 'imported', recordedBy: null, note: '' });
  });

  it('keeps a member with no user doc and says so, instead of dropping the payment', async () => {
    setup([ms('ghost', { method: 'imported', markedBy: null })], []);
    const [row] = (await listPayments('2026-27')).rows;
    expect(row).toMatchObject({ name: '(no user record)', email: '', note: 'No user record for member ghost' });
  });

  it('flags an exec with no user doc', async () => {
    setup([ms('u1', { markedBy: 'gone' })], [['u1', user('Ann', 'ann@x.com')]]);
    const [row] = (await listPayments('2026-27')).rows;
    expect(row).toMatchObject({ recordedBy: '(no user record)', note: 'No user record for exec gone' });
  });

  it('sorts oldest payment first, then by name', async () => {
    setup(
      [ms('b', { paidAt: ts('2026-10-06T00:00:00Z') }), ms('c'), ms('a')],
      [['a', user('Ann', 'a@x')], ['b', user('Bo', 'b@x')], ['c', user('Cy', 'c@x')], ['exec1', user('E', 'e@x')]],
    );
    expect((await listPayments('2026-27')).rows.map((r) => r.name)).toEqual(['Ann', 'Cy', 'Bo']);
  });

  it('looks users up 30 at a time, each person once', async () => {
    const many = Array.from({ length: 65 }, (_, i) => ms(`u${i}`));
    setup(many, []);
    await listPayments('2026-27');
    const lookups = (getDocs as jest.Mock).mock.calls.slice(1);
    const sizes = lookups.map(([q]) => q.rest[0].where[2].length);
    expect(sizes).toEqual([30, 30, 6]); // 65 members + exec1
  });

  it('reports truncation and returns only the first PAYMENT_EXPORT_LIMIT rows', async () => {
    setup(Array.from({ length: PAYMENT_EXPORT_LIMIT + 1 }, (_, i) => ms(`u${i}`)), []);
    const res = await listPayments('2026-27');
    expect(res.truncated).toBe(true);
    expect(res.rows).toHaveLength(PAYMENT_EXPORT_LIMIT);
  });

  it('passes a read failure on', async () => {
    (getDocs as jest.Mock).mockReset().mockRejectedValue(new Error('permission-denied'));
    await expect(listPayments('2026-27')).rejects.toThrow('permission-denied');
  });
});
