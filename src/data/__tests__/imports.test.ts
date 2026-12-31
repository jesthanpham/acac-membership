import { setServerOffset } from '../../domain/serverClock';
import { NOW, resetFake, store, timestamp, transactions } from './fakeFirestore';
import { findListEntry, importMemberList, linkImport, searchImports } from '../imports';

jest.mock('firebase/functions', () => ({ httpsCallable: jest.fn() }));
jest.mock('firebase/firestore', () => jest.requireActual('./fakeFirestore').firestore);
jest.mock('../../firebase', () => ({ db: {}, functions: {} }));

const YEAR = '2026-27';
const opts = { execUid: 'exec1', execName: 'Exec One' };
const entry = (over: object = {}) => ({ name: 'Old', email: 'a@x.ca', year: YEAR, claimedBy: null, ...over });
const al = { name: 'Al', email: 'a@x.ca' };
/** The exec ticked that the ID says this; entry() calls people "Old". */
const seen = { idCheckedName: 'Old' };
const many = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `n${i}`, email: `e${i}@x.ca` }));

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  setServerOffset(0);
  resetFake();
});
afterEach(() => jest.useRealTimers());

describe('importMemberList', () => {
  it('adds new people with who imported them, and skips those already listed or listed twice', async () => {
    resetFake({ 'importedMembers/a@x.ca': entry({ claimedBy: 'u1' }) });
    const res = await importMemberList([al, { name: ' Bo ', email: 'B@x.ca' }, { name: 'Bo', email: 'b@x.ca' }], opts);
    expect(res).toMatchObject({ year: YEAR, imported: 1, renewed: 0, skipped: 2, failed: [] });
    expect(store.get('importedMembers/a@x.ca')).toEqual(entry({ claimedBy: 'u1' }));
    expect(store.get('importedMembers/b@x.ca')).toEqual({ name: 'Bo', email: 'b@x.ca', year: YEAR, claimedBy: null, importedBy: 'exec1' });
  });
  it('renews an entry from an older year, keeping the old years on record', async () => {
    resetFake({ 'importedMembers/a@x.ca': entry({ year: '2025-26', previousYears: { '2024-25': { name: 'Older', claimedBy: null } } }) });
    expect(await importMemberList([al], opts)).toMatchObject({ imported: 0, renewed: 1, linked: 0 });
    expect(store.get('importedMembers/a@x.ca')).toEqual({
      ...al, year: YEAR, claimedBy: null, importedBy: 'exec1',
      previousYears: { '2024-25': { name: 'Older', claimedBy: null }, '2025-26': { name: 'Old', claimedBy: null } },
    });
  });
  it.each(['2027-28', YEAR, undefined, 'last year'])('never touches an entry whose year is %s', async (year) => {
    resetFake({ 'importedMembers/a@x.ca': entry({ year }) });
    expect(await importMemberList([al], opts)).toMatchObject({ imported: 0, renewed: 0, skipped: 1 });
    expect(store.get('importedMembers/a@x.ca')).toEqual(entry({ year }));
  });
  it('can load next season early', async () => {
    resetFake({ 'importedMembers/a@x.ca': entry({ claimedBy: 'u1' }), 'users/u1': { name: 'Al', email: 'a@x.ca' } });
    expect(await importMemberList([al, { name: 'Bo', email: 'b@x.ca' }], { ...opts, year: '2027-28' })).toMatchObject({
      year: '2027-28', imported: 1, renewed: 1, kept: [],
    });
    expect(store.get('importedMembers/a@x.ca')).toMatchObject({ year: '2027-28', claimedBy: null, previousYears: { [YEAR]: { claimedBy: 'u1' } } });
    await expect(importMemberList([al], { ...opts, year: '2027' })).rejects.toThrow('not a membership year');
  });
  describe('next season loaded early leaves on this year', () => {
    const next = { ...opts, year: '2027-28' };
    it('someone who has not signed up yet, so they can still claim this year', async () => {
      resetFake({ 'importedMembers/a@x.ca': entry() });
      const res = await importMemberList([al, { name: 'Bo', email: 'b@x.ca' }], next);
      expect(res).toMatchObject({ imported: 1, renewed: 0, skipped: 1, failed: [], kept: [{ ...al, why: 'not-signed-up' }] });
      expect(store.get('importedMembers/a@x.ca')).toEqual(entry());
      // Once this year is over the same list moves them.
      jest.setSystemTime(new Date('2027-09-02T16:00:00Z'));
      expect(await importMemberList([al], next)).toMatchObject({ renewed: 1, kept: [] });
    });
    it('someone matched by hand, until next year\'s payment can be recorded with the match', async () => {
      const matched = entry({ claimedBy: 'u1' });
      resetFake({ 'importedMembers/a@x.ca': matched, 'users/u1': { name: 'Al', email: 'other@x.ca' } });
      expect(await importMemberList([al], next)).toMatchObject({ renewed: 0, linked: 0, kept: [{ ...al, why: 'matched' }] });
      expect(store.get('importedMembers/a@x.ca')).toEqual(matched);
      jest.setSystemTime(new Date('2027-03-01T16:00:00Z'));
      expect(await importMemberList([al], next)).toMatchObject({ renewed: 1, linked: 1, kept: [] });
      expect(store.get('importedMembers/a@x.ca')).toMatchObject({ year: '2027-28', claimedBy: 'u1' });
      expect(store.get('memberships/2027-28_u1')).toMatchObject({ method: 'imported', carriedOver: true });
    });
  });
  it('refuses to import without knowing who is importing', async () => {
    await expect(importMemberList([al], { execUid: '' })).rejects.toThrow('Sign in again');
  });

  describe('a member an exec matched by hand last year', () => {
    const lastYear = (over: object = {}) => ({
      'importedMembers/a@x.ca': entry({ year: '2025-26', claimedBy: 'u1' }),
      'users/u1': { name: 'Al', email: 'other@x.ca' },
      ...over,
    });
    it('is matched and active again', async () => {
      resetFake(lastYear());
      expect(await importMemberList([al], opts)).toMatchObject({ renewed: 1, linked: 1 });
      expect(store.get('importedMembers/a@x.ca')).toMatchObject({ claimedBy: 'u1', previousYears: { '2025-26': { claimedBy: 'u1' } } });
      expect(store.get(`memberships/${YEAR}_u1`)).toMatchObject({ uid: 'u1', method: 'imported', markedBy: 'exec1', markedByName: 'Exec One', carriedOver: true });
      expect(store.get(`memberships/${YEAR}_u1`)).not.toHaveProperty('idChecked'); // nobody looked at an ID
      expect(store.get('users/u1')).toMatchObject({ memberNo: 1 });
    });
    it('keeps the member number they have', async () => {
      resetFake(lastYear({ 'users/u1': { name: 'Al', email: 'other@x.ca', memberNo: 5 } }));
      expect(await importMemberList([al], opts)).toMatchObject({ linked: 1 });
      expect(store.get('users/u1')).toMatchObject({ memberNo: 5 });
      expect(store.has('counters/members')).toBe(false);
    });
    it('is not needed when the account has the listed email: they claim it themselves', async () => {
      resetFake(lastYear({ 'users/u1': { name: 'Al', email: 'a@x.ca' } }));
      expect(await importMemberList([al], opts)).toMatchObject({ renewed: 1, linked: 0 });
      expect(store.get('importedMembers/a@x.ca')).toMatchObject({ claimedBy: null });
    });
    it('keeps a payment already made this year, undone or not', async () => {
      const undone = { uid: 'u1', year: YEAR, method: 'cash', voidedAt: timestamp(NOW), voidedBy: 'e' };
      resetFake(lastYear({ [`memberships/${YEAR}_u1`]: undone }));
      expect(await importMemberList([al], opts)).toMatchObject({ linked: 0 });
      expect(store.get(`memberships/${YEAR}_u1`)).toEqual(undone);
      expect(store.get('importedMembers/a@x.ca')).toMatchObject({ claimedBy: 'u1' });
    });
    it('is not carried over to a deleted account or from more than a year ago', async () => {
      resetFake({ 'importedMembers/a@x.ca': entry({ year: '2025-26', claimedBy: 'gone' }) });
      await importMemberList([al], opts);
      expect(store.get('importedMembers/a@x.ca')).toMatchObject({ claimedBy: null });
      resetFake(lastYear({ 'importedMembers/a@x.ca': entry({ year: '2024-25', claimedBy: 'u1' }) }));
      expect(await importMemberList([al], opts)).toMatchObject({ renewed: 1, linked: 0 });
    });
  });

  it('keeps the groups that worked, names the ones that failed, and a rerun finishes them', async () => {
    transactions.fail = [null, new Error('odd'), null];
    const seen: number[] = [];
    const res = await importMemberList(many(250), { ...opts, onChunk: (c) => seen.push(c.imported) });
    expect(seen).toEqual([100, 0, 50]);
    expect(res).toMatchObject({ imported: 150, skipped: 0 });
    expect(res.failed).toEqual(many(250).slice(100, 200));
    expect(res.chunks.map((c) => c.reason)).toEqual([null, 'The server refused them.', null]);
    expect(await importMemberList(many(250), opts)).toMatchObject({ imported: 100, skipped: 150, failed: [] });
  });
  it('stops trying once the connection is gone', async () => {
    transactions.fail = [null, Object.assign(new Error('offline'), { code: 'unavailable' })];
    const res = await importMemberList(many(250), opts);
    expect(res).toMatchObject({ imported: 100 });
    expect(res.failed).toHaveLength(150);
    expect(res.chunks.map((c) => c.reason)).toEqual([null, 'No connection.', 'No connection.']);
  });
  it('reports an address that cannot be stored instead of failing its group', async () => {
    const bad = { name: 'Bad', email: 'a/b@x.ca' };
    expect(await importMemberList([bad, al], opts)).toMatchObject({ imported: 1, failed: [bad] });
  });
});

describe('linkImport', () => {
  it('records the payment and claims the entry', async () => {
    resetFake({ 'importedMembers/a@x.ca': entry(), 'users/u1': { name: 'Al' }, 'counters/members': { next: 7, lastUid: 'u0' } });
    await linkImport('A@x.ca ', 'u1', 'exec1', 'Exec One', seen);
    expect(store.get(`memberships/${YEAR}_u1`)).toMatchObject({ uid: 'u1', method: 'imported', markedBy: 'exec1', markedByName: 'Exec One', voidedAt: null, idChecked: true });
    expect(store.get(`memberships/${YEAR}_u1`)).not.toHaveProperty('carriedOver');
    expect(store.get('importedMembers/a@x.ca')).toMatchObject({ claimedBy: 'u1', importedBy: 'exec1' });
    expect(store.get('users/u1')).toEqual({ name: 'Al', memberNo: 7 });
    expect(store.get('counters/members')).toEqual({ next: 8, lastUid: 'u1' });
  });
  it.each([
    ['is missing', {}, 'Not on the imported list'],
    ['belongs to someone else', { 'importedMembers/a@x.ca': entry({ claimedBy: 'u9' }) }, 'Already linked'],
    ['is for another year', { 'importedMembers/a@x.ca': entry({ year: '2025-26' }) }, 'That list entry is for a different year'],
    ['is matched to nobody', { 'importedMembers/a@x.ca': entry() }, 'Unknown member'],
    ['is for a member who paid', { 'importedMembers/a@x.ca': entry(), 'users/u1': { name: 'Al' }, [`memberships/${YEAR}_u1`]: { uid: 'u1', year: YEAR, method: 'cash' } }, 'Already paid for this year'],
  ])('changes nothing when the entry %s', async (_n, docs, message) => {
    resetFake(docs);
    const before = [...store];
    await expect(linkImport('a@x.ca', 'u1', 'exec1', null, seen)).rejects.toThrow(message);
    expect([...store]).toEqual(before);
  });
  it.each([
    ['nothing', undefined],
    ['an empty name', { idCheckedName: '' }],
    ['a blank name', { idCheckedName: '  ' }],
  ])('writes nothing without the ID check: %s', async (_n, check) => {
    resetFake({ 'importedMembers/a@x.ca': entry(), 'users/u1': { name: 'Al' } });
    const before = [...store];
    await expect(linkImport('a@x.ca', 'u1', 'exec1', 'Exec One', check as never)).rejects.toThrow('Check their ID');
    expect([...store]).toEqual(before);
    expect(transactions.writes).toEqual([]);
  });
  it('writes nothing if the name on the entry is no longer the one the exec checked', async () => {
    resetFake({ 'importedMembers/a@x.ca': entry({ name: 'Someone Else' }), 'users/u1': { name: 'Al' } });
    const before = [...store];
    await expect(linkImport('a@x.ca', 'u1', 'exec1', 'Exec One', seen)).rejects.toThrow('List entry changed, check again');
    expect([...store]).toEqual(before);
  });
  it('puts back an undone payment for the member who holds the entry', async () => {
    resetFake({
      'importedMembers/a@x.ca': entry({ claimedBy: 'u1' }),
      'users/u1': { name: 'Al', memberNo: 3 },
      [`memberships/${YEAR}_u1`]: { uid: 'u1', year: YEAR, method: 'imported', paidAt: timestamp(NOW), voidedAt: timestamp(NOW), voidedBy: 'e' },
    });
    await linkImport('a@x.ca', 'u1', 'exec1', null, seen);
    expect(store.get(`memberships/${YEAR}_u1`)).toMatchObject({
      voidedAt: null, voidedBy: null, idChecked: true, previous: [{ method: 'imported', voidedBy: 'e', idChecked: null, carriedOver: null }],
    });
    expect(store.get('users/u1')!.memberNo).toBe(3);
  });
});

describe('findListEntry', () => {
  it('finds the free entry under that email for that year, however the email is typed', async () => {
    resetFake({
      'importedMembers/a@x.ca': entry(),
      'importedMembers/b@x.ca': entry({ email: 'b@x.ca', claimedBy: 'u9' }),
      'importedMembers/c@x.ca': entry({ email: 'c@x.ca', year: '2025-26' }),
    });
    expect(await findListEntry(' A@X.ca ', YEAR)).toMatchObject({ email: 'a@x.ca' });
    expect(await findListEntry('b@x.ca', YEAR)).toBeNull(); // someone already has it
    expect(await findListEntry('c@x.ca', YEAR)).toBeNull(); // another year
    expect(await findListEntry('d@x.ca', YEAR)).toBeNull();
    expect(await findListEntry('', YEAR)).toBeNull();
  });
});

describe('searchImports', () => {
  it('matches names and emails among unclaimed entries of the year', async () => {
    resetFake({
      'importedMembers/zed@x.ca': entry({ name: 'Zoë Alan', email: 'zed@x.ca' }),
      'importedMembers/al@x.ca': entry({ name: 'Bo', email: 'al@x.ca' }),
      'importedMembers/am@x.ca': entry({ name: 'Alma', email: 'am@x.ca', claimedBy: 'u3' }),
      'importedMembers/an@x.ca': entry({ name: 'Alba', email: 'an@x.ca', year: '2025-26' }),
    });
    expect((await searchImports('al')).map((r) => r.email)).toEqual(['al@x.ca', 'zed@x.ca']);
    expect((await searchImports('zoe')).map((r) => r.email)).toEqual(['zed@x.ca']);
    expect(await searchImports('  ')).toEqual([]);
  });
  it('finds an unclaimed entry behind many claimed ones', async () => {
    resetFake(Object.fromEntries(many(80).map((r, i) => [`importedMembers/${r.email}`, entry({ ...r, name: 'Al', claimedBy: i === 79 ? null : 'u' })])));
    expect((await searchImports('al')).map((r) => r.email)).toEqual(['e79@x.ca']);
  });
});
