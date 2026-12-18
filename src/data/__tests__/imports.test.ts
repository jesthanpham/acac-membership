import { getDocs, runTransaction } from 'firebase/firestore';
import { membershipYear } from '../../domain/membershipYear';
import { importMembers, linkImport, searchImports } from '../imports';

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
}));
jest.mock('../../firebase', () => ({ db: {}, functions: {} }));

const snap = (data: object | null) => ({ exists: () => data !== null, data: () => data });
beforeEach(() => jest.clearAllMocks());

describe('importMembers', () => {
  type Entry = Record<string, unknown>;
  /** A tiny store: getDocs sees `listed`, transactions read and write `store`. */
  const useStore = (store: Record<string, Entry>, listed: Record<string, Entry> = { ...store }) => {
    (getDocs as jest.Mock).mockResolvedValue({ docs: Object.entries(listed).map(([id, d]) => ({ id, data: () => d })) });
    const writesPerTx: number[] = [];
    (runTransaction as jest.Mock).mockImplementation(async (_db, fn) => {
      const writes: [string, Entry][] = [];
      const res = await fn({
        get: async (ref: { path: string }) => {
          if (writes.length) throw new Error('reads must come before writes');
          return snap(store[ref.path.replace('importedMembers/', '')] ?? null);
        },
        set: (ref: { path: string }, d: Entry) => writes.push([ref.path.replace('importedMembers/', ''), d]),
      });
      writes.forEach(([id, d]) => (store[id] = d));
      writesPerTx.push(writes.length);
      return res;
    });
    return writesPerTx;
  };
  const entry = (year: unknown, claimedBy: string | null = null) => ({ name: 'Old', email: 'a@x.ca', year, claimedBy });

  it('skips emails already present and writes the rest', async () => {
    const store: Record<string, Entry> = { 'a@x.ca': entry('2026-27', 'u1') };
    useStore(store);
    const res = await importMembers([{ name: ' Al ', email: 'a@x.ca' }, { name: ' Bo ', email: 'B@x.ca' }], '2026-27');
    expect(res).toEqual({ added: 1, renewed: 0, skipped: 1 });
    expect(store).toEqual({
      'a@x.ca': entry('2026-27', 'u1'),
      'b@x.ca': { name: 'Bo', email: 'b@x.ca', year: '2026-27', claimedBy: null },
    });
  });
  it('renews an entry from an older year, keeping the old year on record', async () => {
    const store: Record<string, Entry> = {
      'a@x.ca': { ...entry('2025-26', 'u1'), previousYears: { '2024-25': { name: 'Older', claimedBy: null } } },
    };
    useStore(store);
    expect(await importMembers([{ name: 'Al', email: 'a@x.ca' }], '2026-27')).toEqual({ added: 0, renewed: 1, skipped: 0 });
    expect(store['a@x.ca']).toEqual({
      name: 'Al', email: 'a@x.ca', year: '2026-27', claimedBy: null,
      previousYears: { '2024-25': { name: 'Older', claimedBy: null }, '2025-26': { name: 'Old', claimedBy: 'u1' } },
    });
  });
  it.each(['2027-28', '2026-27', undefined, 'last year'])('never touches an entry whose year is %s', async (year) => {
    const store: Record<string, Entry> = { 'a@x.ca': entry(year) };
    useStore(store);
    expect(await importMembers([{ name: 'Al', email: 'a@x.ca' }], '2026-27')).toEqual({ added: 0, renewed: 0, skipped: 1 });
    expect(store['a@x.ca']).toEqual(entry(year));
  });
  it('compares years across the century', async () => {
    useStore({ 'a@x.ca': entry('2098-99') });
    expect(await importMembers([{ name: 'Al', email: 'a@x.ca' }], '2099-00')).toMatchObject({ renewed: 1 });
  });
  it('leaves an entry that was renewed and claimed, or added, after the list was read', async () => {
    const store: Record<string, Entry> = { 'a@x.ca': entry('2026-27', 'u1'), 'b@x.ca': entry('2026-27', 'u2') };
    useStore(store, { 'a@x.ca': entry('2025-26', 'u1') });
    const res = await importMembers([{ name: 'Al', email: 'a@x.ca' }, { name: 'Bo', email: 'b@x.ca' }], '2026-27');
    expect(res).toEqual({ added: 0, renewed: 0, skipped: 2 });
    expect(store).toEqual({ 'a@x.ca': entry('2026-27', 'u1'), 'b@x.ca': entry('2026-27', 'u2') });
  });
  it('counts the same email twice as one entry', async () => {
    useStore({});
    const row = { name: 'Al', email: 'a@x.ca' };
    expect(await importMembers([row, { ...row, email: 'A@x.ca' }], '2026-27')).toEqual({ added: 1, renewed: 0, skipped: 1 });
  });
  it('writes a large list in transactions of at most 100, and a rerun after a failure finishes it', async () => {
    const store: Record<string, Entry> = {};
    const rows = Array.from({ length: 250 }, (_, i) => ({ name: `n${i}`, email: `e${i}@x.ca` }));
    for (let i = 0; i < 120; i++) store[`e${i}@x.ca`] = entry('2025-26', `u${i}`);
    const writesPerTx = useStore(store);
    const commit = (runTransaction as jest.Mock).getMockImplementation()!;
    (runTransaction as jest.Mock).mockImplementationOnce(commit).mockRejectedValueOnce(new Error('offline'));
    await expect(importMembers(rows, '2026-27')).rejects.toThrow('offline');
    expect(writesPerTx).toEqual([100]);

    const rerunWrites = useStore(store);
    expect(await importMembers(rows, '2026-27')).toEqual({ added: 130, renewed: 20, skipped: 100 });
    expect(rerunWrites).toEqual([100, 50]);
    expect(store['e0@x.ca'].previousYears).toEqual({ '2025-26': { name: 'Old', claimedBy: 'u0' } });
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
