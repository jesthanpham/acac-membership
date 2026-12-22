import { act, renderHook } from '@testing-library/react-native';
import { resetServerOffset, setServerOffset } from '../../domain/serverClock';
import { active, NOW, resetFake, store, timestamp, transactions } from './fakeFirestore';
import {
  approvePhoto, getMembership, listMembers, listPayments, listPaymentYears, listPhotosWaiting, markPaid, PAYMENT_EXPORT_LIMIT,
  searchMembers, useMyMemberships, voidMembership,
} from '../memberships';
import { SaveTimeoutError } from '../saving';

jest.mock('firebase/functions', () => ({ httpsCallable: jest.fn() }));
jest.mock('firebase/firestore', () => jest.requireActual('./fakeFirestore').firestore);
jest.mock('../../firebase', () => ({ db: {}, functions: {} }));

const YEAR = '2026-27';
const user = (name: string, over: object = {}) => ({
  name, email: `${name.split(' ')[0].toLowerCase()}@x.ca`, role: 'member', photoPath: null, pendingPhotoPath: null, ...over,
});
const payment = (uid: string, over: object = {}) => ({
  uid, year: YEAR, method: 'cash', markedBy: 'exec1', paidAt: timestamp('2026-10-05T18:30:00Z'), ...over,
});
const voided = { voidedAt: timestamp('2026-10-06T14:00:00Z'), voidedBy: 'exec1' };

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  resetServerOffset();
  resetFake();
});
afterEach(() => jest.useRealTimers());

describe('markPaid', () => {
  it('records the payment with the exec name and approves the pending photo the exec saw', async () => {
    resetFake({ 'users/u1': user('Ann', { pendingPhotoPath: 'photos/u1/1.jpg' }) });
    await markPaid('u1', 'cash', 'exec1', 'photos/u1/1.jpg', ' Exec One ');
    expect(store.get(`memberships/${YEAR}_u1`)).toEqual({
      uid: 'u1', year: YEAR, method: 'cash', markedBy: 'exec1', markedByName: 'Exec One', paidAt: expect.anything(), voidedAt: null, voidedBy: null,
    });
    expect(store.get('users/u1')).toMatchObject({ photoPath: 'photos/u1/1.jpg', pendingPhotoPath: null });
  });
  it('uses the year on the server, not on a device with the wrong date', async () => {
    resetFake({ 'users/u1': user('Ann') });
    setServerOffset(365 * 24 * 60 * 60_000);
    await markPaid('u1', 'cash', 'exec1', null);
    expect(store.has('memberships/2027-28_u1')).toBe(true);
  });
  it('records payment but leaves a pending photo outside the member folder alone', async () => {
    resetFake({ 'users/u1': user('Ann', { pendingPhotoPath: 'photos/other/1.jpg' }) });
    await markPaid('u1', 'etransfer', 'exec1', 'photos/other/1.jpg');
    expect(store.get(`memberships/${YEAR}_u1`)).toMatchObject({ method: 'etransfer', markedByName: null });
    expect(store.get('users/u1')).toMatchObject({ photoPath: null, pendingPhotoPath: 'photos/other/1.jpg' });
  });
  it.each([
    ['a different photo', 'photos/u1/2.jpg'],
    ['no photo', null],
  ])('records nothing if the exec saw %s', async (_n, seen) => {
    resetFake({ 'users/u1': user('Ann', { pendingPhotoPath: 'photos/u1/1.jpg' }) });
    await expect(markPaid('u1', 'cash', 'exec1', seen)).rejects.toThrow('Photo changed, check again');
    expect(store.has(`memberships/${YEAR}_u1`)).toBe(false);
    expect(store.get('users/u1')).toMatchObject({ photoPath: null });
  });
  it('does not overwrite a payment that counts, or pay for nobody', async () => {
    resetFake({ 'users/u1': user('Ann'), [`memberships/${YEAR}_u1`]: payment('u1', { method: 'etransfer' }) });
    await expect(markPaid('u1', 'cash', 'exec1', null)).rejects.toThrow('Already paid for this year');
    expect(store.get(`memberships/${YEAR}_u1`)).toMatchObject({ method: 'etransfer' });
    await expect(markPaid('ghost', 'cash', 'exec1', null)).rejects.toThrow('Unknown member');
  });
  it('gives up with a SaveTimeoutError when the connection hangs', async () => {
    transactions.fail = ['hang'];
    const check = expect(markPaid('u1', 'cash', 'exec1', null)).rejects.toBeInstanceOf(SaveTimeoutError);
    await jest.advanceTimersByTimeAsync(15_000);
    await check;
  });
});

describe('voidMembership', () => {
  it('marks the payment undone and keeps the rest; the member can then pay again', async () => {
    resetFake({ 'users/u1': user('Ann'), [`memberships/${YEAR}_u1`]: payment('u1') });
    await voidMembership('u1', YEAR, 'exec2');
    expect(store.get(`memberships/${YEAR}_u1`)).toMatchObject({ method: 'cash', markedBy: 'exec1', voidedBy: 'exec2' });
    expect(store.get(`memberships/${YEAR}_u1`)!.voidedAt.toDate()).toEqual(NOW);
    await markPaid('u1', 'etransfer', 'exec1', null);
    expect(store.get(`memberships/${YEAR}_u1`)).toMatchObject({ method: 'etransfer', voidedAt: null, voidedBy: null });
  });
  it('keeps the first exec when undone twice, and refuses when there is no payment', async () => {
    resetFake({ [`memberships/${YEAR}_u1`]: payment('u1', voided) });
    await voidMembership('u1', YEAR, 'exec2');
    expect(store.get(`memberships/${YEAR}_u1`)).toMatchObject({ voidedBy: 'exec1' });
    await expect(voidMembership('u2', YEAR, 'exec2')).rejects.toThrow('There is no payment to undo');
  });
});

describe('approvePhoto', () => {
  it('approves the photo the exec saw', async () => {
    resetFake({ 'users/u1': user('Ann', { pendingPhotoPath: 'photos/u1/1.jpg' }) });
    await approvePhoto('u1', 'photos/u1/1.jpg');
    expect(store.get('users/u1')).toMatchObject({ photoPath: 'photos/u1/1.jpg', pendingPhotoPath: null });
  });
  it.each([
    ['is outside the member folder', 'photos/x/1.jpg', 'photos/x/1.jpg', 'Photo path does not belong to this member'],
    ['changed since the exec looked', 'photos/u1/2.jpg', 'photos/u1/1.jpg', 'Photo changed, check again'],
  ])('approves nothing when the photo %s', async (_n, pending, seen, message) => {
    resetFake({ 'users/u1': user('Ann', { pendingPhotoPath: pending }) });
    await expect(approvePhoto('u1', seen)).rejects.toThrow(message);
    expect(store.get('users/u1')).toMatchObject({ photoPath: null, pendingPhotoPath: pending });
  });
});

test('getMembership returns null when there is none', async () => {
  expect(await getMembership('u1', YEAR)).toBeNull();
});

describe('member lists', () => {
  beforeEach(() =>
    resetFake({
      'users/b': user('Bo Lee'),
      'users/a': user('Ann Wu'),
      'users/c': user('Cy Annan'),
      [`memberships/${YEAR}_a`]: payment('a'),
      [`memberships/${YEAR}_b`]: payment('b', voided),
      'memberships/2025-26_c': payment('c', { year: '2025-26' }),
    }),
  );
  it('lists everyone by name; an undone or older payment is not paid', async () => {
    expect((await listMembers(YEAR)).map((r) => [r.uid, r.paid])).toEqual([['a', true], ['b', false], ['c', false]]);
  });
  it('searches any word of the name, and nothing for an empty query', async () => {
    expect((await searchMembers('ann')).map((r) => r.uid)).toEqual(['a', 'c']);
    expect((await searchMembers('lee')).map((r) => r.uid)).toEqual(['b']);
    expect(await searchMembers('  ')).toEqual([]);
  });
  it('lists every waiting photo, oldest upload first', async () => {
    resetFake(Object.fromEntries(
      Array.from({ length: 60 }, (_, i) => [`users/u${i}`, user(`N${i}`, { pendingPhotoPath: `photos/u${i}/${1000 - i}.jpg` })]),
    ));
    store.set('users/none', user('None'));
    const rows = await listPhotosWaiting();
    expect(rows).toHaveLength(60);
    expect([rows[0].uid, rows[59].uid]).toEqual(['u59', 'u0']);
  });
});

describe('listPayments', () => {
  const exec = { 'users/exec1': user('Exec One') };

  it('joins names, emails and the recording exec, for one year', async () => {
    resetFake({
      ...exec, 'users/u1': user('Ann'), [`memberships/${YEAR}_u1`]: payment('u1'), 'memberships/2025-26_u1': payment('u1', { year: '2025-26' }),
    });
    expect(await listPayments(YEAR)).toEqual({
      truncated: false,
      rows: [{
        name: 'Ann', email: 'ann@x.ca', method: 'cash', paidAt: new Date('2026-10-05T18:30:00Z'), recordedBy: 'Exec One', year: YEAR, note: '', voided: null,
      }],
    });
  });
  it('prefers the name stored with the payment, even if that exec is gone', async () => {
    resetFake({ 'users/u1': user('Ann'), [`memberships/${YEAR}_u1`]: payment('u1', { markedBy: 'gone', markedByName: 'Old Exec' }) });
    expect((await listPayments(YEAR)).rows[0]).toMatchObject({ recordedBy: 'Old Exec', note: '' });
  });
  it('keeps payments whose member or exec has no user doc, and says so', async () => {
    resetFake({ [`memberships/${YEAR}_ghost`]: payment('ghost', { markedBy: 'gone' }) });
    expect((await listPayments(YEAR)).rows[0]).toMatchObject({
      name: '(no user record)', email: '', recordedBy: '(no user record)', note: 'No user record for member ghost; No user record for exec gone',
    });
  });
  it('marks an undone payment with when and who', async () => {
    resetFake({ ...exec, 'users/u1': user('Ann'), [`memberships/${YEAR}_u1`]: payment('u1', voided) });
    expect((await listPayments(YEAR)).rows[0].voided).toEqual({ at: new Date('2026-10-06T14:00:00Z'), by: 'Exec One' });
  });
  it('adds that year\'s imported people nobody claimed, but not one who already paid another way', async () => {
    const entry = (email: string, over: object = {}) => ({ name: email[0].toUpperCase(), email, year: YEAR, claimedBy: null, ...over });
    resetFake({
      ...exec,
      'users/u1': user('Ann'),
      [`memberships/${YEAR}_u1`]: payment('u1'),
      'importedMembers/z@x.ca': entry('z@x.ca'),
      'importedMembers/p@x.ca': entry('p@x.ca', { year: '2027-28', previousYears: { [YEAR]: { name: 'Pat Then', claimedBy: null } } }),
      'importedMembers/q@x.ca': entry('q@x.ca', { claimedBy: 'u5' }),
      'importedMembers/r@x.ca': entry('r@x.ca', { year: '2025-26' }),
      'importedMembers/ann@x.ca': entry('ann@x.ca'),
    });
    const rows = (await listPayments(YEAR)).rows;
    expect(rows.map((r) => [r.name, r.notSignedUp ?? false])).toEqual([['Ann', false], ['Pat Then', true], ['Z', true]]);
  });
  it('sorts oldest payment first, then by name', async () => {
    resetFake({
      ...exec, 'users/a': user('Ann'), 'users/b': user('Bo'), 'users/c': user('Cy'),
      [`memberships/${YEAR}_b`]: payment('b', { paidAt: timestamp('2026-10-04T00:00:00Z') }),
      [`memberships/${YEAR}_c`]: payment('c'),
      [`memberships/${YEAR}_a`]: payment('a'),
    });
    expect((await listPayments(YEAR)).rows.map((r) => r.name)).toEqual(['Bo', 'Ann', 'Cy']);
  });
  it('looks up more people than one query may ask for', async () => {
    const uids = Array.from({ length: 65 }, (_, i) => `u${i}`);
    resetFake({
      ...exec,
      ...Object.fromEntries(uids.flatMap((u) => [[`users/${u}`, user(u)], [`memberships/${YEAR}_${u}`, payment(u)]])),
    });
    expect((await listPayments(YEAR)).rows.filter((r) => r.note === '')).toHaveLength(65);
  });
  it('says when there are more payments than it reads', async () => {
    resetFake(Object.fromEntries(Array.from({ length: PAYMENT_EXPORT_LIMIT + 1 }, (_, i) => [`memberships/${YEAR}_u${i}`, payment(`u${i}`)])));
    const res = await listPayments(YEAR);
    expect(res.truncated).toBe(true);
    expect(res.rows).toHaveLength(PAYMENT_EXPORT_LIMIT);
  });
});

test('listPaymentYears finds years from payments and imported lists, newest first', async () => {
  resetFake({
    'memberships/2024-25_a': payment('a', { year: '2024-25' }),
    'memberships/2024-25_b': payment('b', { year: '2024-25' }),
    'memberships/2026-27_a': payment('a'),
    'importedMembers/z@x.ca': { year: '2027-28', previousYears: { '2025-26': { name: 'Z', claimedBy: null } } },
  });
  expect(await listPaymentYears()).toEqual(['2027-28', '2026-27', '2025-26', '2024-25']);
});

describe('useMyMemberships', () => {
  const snap = (docs: object[], fromCache = false) => ({ empty: docs.length === 0, docs: docs.map((d) => ({ data: () => d })), metadata: { fromCache } });

  it('stays loading on an empty offline answer, reports an error, then recovers with a new listener', async () => {
    const { result } = await renderHook(() => useMyMemberships('u1'));
    await act(async () => active('memberships')[0].next(snap([], true)));
    expect(result.current).toEqual({ memberships: null, fromCache: true, status: 'loading' });
    await act(async () => active('memberships')[0].next(snap([payment('u1')])));
    expect(result.current).toMatchObject({ status: 'ready', fromCache: false });

    await act(async () => active('memberships')[0].error(new Error('unavailable')));
    expect(result.current.status).toBe('error');
    expect(result.current.memberships).toHaveLength(1);
    expect(active('memberships')).toHaveLength(0);
    await act(async () => void jest.advanceTimersByTime(1000));
    await act(async () => active('memberships')[0].next(snap([])));
    expect(result.current).toEqual({ memberships: [], fromCache: false, status: 'ready' });
  });
});
