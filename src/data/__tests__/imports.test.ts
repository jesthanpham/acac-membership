import { getDocs, runTransaction, writeBatch } from 'firebase/firestore';
import { membershipYear } from '../../domain/membershipYear';
import { importMembers, linkImport, searchImports } from '../imports';

const mockBatch = { set: jest.fn(), commit: jest.fn(async () => {}) };
jest.mock('firebase/firestore', () => ({
  collection: jest.fn((_d: unknown, p: string) => ({ path: p })),
  doc: jest.fn((_d: unknown, ...p: string[]) => ({ path: p.join('/') })),
  documentId: jest.fn(() => '__name__'),
  getDocs: jest.fn(),
  limit: jest.fn((n: number) => ({ limit: n })),
  orderBy: jest.fn((f: string) => ({ orderBy: f })),
  startAt: jest.fn((v: string) => ({ startAt: v })),
  endAt: jest.fn((v: string) => ({ endAt: v })),
  query: jest.fn((c: unknown, ...rest: unknown[]) => ({ c, rest })),
  runTransaction: jest.fn(),
  serverTimestamp: jest.fn(() => 'TS'),
  writeBatch: jest.fn(() => mockBatch),
}));
jest.mock('../../firebase', () => ({ db: {}, functions: {} }));

const snap = (data: object | null) => ({ exists: () => data !== null, data: () => data });
beforeEach(() => jest.clearAllMocks());

describe('importMembers', () => {
  it('skips emails already present and writes the rest', async () => {
    (getDocs as jest.Mock).mockResolvedValue({ docs: [{ id: 'a@x.ca' }] });
    const res = await importMembers(
      [{ name: ' Al ', email: 'a@x.ca' }, { name: ' Bo ', email: 'b@x.ca' }],
      '2026-27',
    );
    expect(res).toEqual({ added: 1, skipped: 1 });
    expect(mockBatch.set).toHaveBeenCalledTimes(1);
    expect(mockBatch.set).toHaveBeenCalledWith({ path: 'importedMembers/b@x.ca' }, { name: 'Bo', email: 'b@x.ca', year: '2026-27', claimedBy: null });
  });
  it('commits in batches of at most 400', async () => {
    (getDocs as jest.Mock).mockResolvedValue({ docs: [] });
    const rows = Array.from({ length: 850 }, (_, i) => ({ name: `n${i}`, email: `e${i}@x.ca` }));
    const res = await importMembers(rows, '2026-27');
    expect(res).toEqual({ added: 850, skipped: 0 });
    expect(writeBatch).toHaveBeenCalledTimes(3);
    expect(mockBatch.commit).toHaveBeenCalledTimes(3);
  });
});

describe('linkImport', () => {
  const year = membershipYear(new Date());
  const run = (reads: (object | null)[]) => {
    const tx = { get: jest.fn(), set: jest.fn(), update: jest.fn() };
    reads.forEach((r) => tx.get.mockResolvedValueOnce(snap(r)));
    (runTransaction as jest.Mock).mockImplementation(async (_db, fn) => fn(tx));
    return tx;
  };
  it('creates the membership and claims the entry', async () => {
    const tx = run([{ name: 'A', email: 'a@x.ca', year, claimedBy: null }, null]);
    await linkImport('A@x.ca ', 'u1', 'exec1');
    expect(tx.set).toHaveBeenCalledWith({ path: `memberships/${year}_u1` }, { uid: 'u1', year, method: 'imported', markedBy: 'exec1', paidAt: 'TS' });
    expect(tx.update).toHaveBeenCalledWith({ path: 'importedMembers/a@x.ca' }, { claimedBy: 'u1' });
  });
  it('rejects a missing entry', async () => {
    run([null]);
    await expect(linkImport('a@x.ca', 'u1', 'e')).rejects.toThrow('Not on the imported list');
  });
  it('rejects an already linked entry', async () => {
    run([{ year, claimedBy: 'u9' }]);
    await expect(linkImport('a@x.ca', 'u1', 'e')).rejects.toThrow('Already linked');
  });
  it('rejects an entry for another year', async () => {
    run([{ year: '1999-00', claimedBy: null }]);
    await expect(linkImport('a@x.ca', 'u1', 'e')).rejects.toThrow('That list entry is for a different year');
  });
  it('rejects a member who already paid', async () => {
    const tx = run([{ year, claimedBy: null }, { uid: 'u1' }]);
    await expect(linkImport('a@x.ca', 'u1', 'e')).rejects.toThrow('Already paid for this year');
    expect(tx.set).not.toHaveBeenCalled();
  });
});

describe('searchImports', () => {
  it('returns unclaimed entries for the current year matching the prefix', async () => {
    const y = membershipYear(new Date());
    (getDocs as jest.Mock).mockResolvedValue({
      docs: [
        { id: 'al@x.ca', data: () => ({ name: 'Al', email: 'al@x.ca', year: y, claimedBy: null }) },
        { id: 'am@x.ca', data: () => ({ name: 'Am', email: 'am@x.ca', year: y, claimedBy: 'u3' }) },
        { id: 'an@x.ca', data: () => ({ name: 'An', email: 'an@x.ca', year: '1999-00', claimedBy: null }) },
      ],
    });
    const res = await searchImports(' A');
    expect(res.map((r) => r.email)).toEqual(['al@x.ca']);
    expect(await searchImports('  ')).toEqual([]);
  });
});
