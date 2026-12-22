import { act, renderHook } from '@testing-library/react-native';
import { resetServerOffset } from '../../domain/serverClock';
import { active, NOW, resetFake, store, timestamp, transactions } from './fakeFirestore';
import { addNonMember, checkIn, checkInAtDoor, createEvent, deleteEvent, updateEvent, useAttendance, useEvent, useEvents } from '../events';

jest.mock('firebase/functions', () => ({ httpsCallable: jest.fn() }));
jest.mock('firebase/firestore', () => jest.requireActual('./fakeFirestore').firestore);
jest.mock('../../firebase', () => ({ db: {}, functions: {} }));

const CHECKIN = 'events/e1/checkins/u1';
const event = { name: 'Night', date: '2026-10-15', createdBy: 'exec1', nonMemberCount: 0 };
const paid = { uid: 'u1', year: '2026-27', method: 'cash', markedBy: 'exec1' };
const door = (over: Record<string, object> = {}) =>
  resetFake({
    'events/e1': event,
    'users/u1': { name: 'Ann', photoPath: 'photos/u1/1.jpg' },
    'memberships/2026-27_u1': paid,
    ...over,
  });

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  resetServerOffset();
  door();
});
afterEach(() => jest.useRealTimers());

describe('checkInAtDoor', () => {
  it('checks a member in once; a second scan says when and who', async () => {
    expect(await checkInAtDoor('e1', 'u1', 'exec1')).toMatchObject({ outcome: 'member', member: { uid: 'u1', name: 'Ann' } });
    expect(store.get(CHECKIN)).toMatchObject({ uid: 'u1', name: 'Ann', scannedBy: 'exec1' });
    expect(await checkInAtDoor('e1', 'u1', 'exec2')).toMatchObject({ outcome: 'duplicate', firstScannedAt: NOW, scannedBy: 'exec1' });
    expect(store.get(CHECKIN)).toMatchObject({ scannedBy: 'exec1' });
  });
  it('still checks in a paid member with no approved photo, but says so', async () => {
    door({ 'users/u1': { name: 'Ann', photoPath: null } });
    expect((await checkInAtDoor('e1', 'u1', 'exec1')).outcome).toBe('member-no-photo');
    expect(store.has(CHECKIN)).toBe(true);
  });
  it('turns away someone whose payment was undone', async () => {
    door({ 'memberships/2026-27_u1': { ...paid, voidedAt: timestamp(NOW), voidedBy: 'exec1' } });
    expect((await checkInAtDoor('e1', 'u1', 'exec1')).outcome).toBe('not-member');
    expect(store.has(CHECKIN)).toBe(false);
  });
  it('writes nothing for a missing event, an unknown member or no exec', async () => {
    await expect(checkInAtDoor('gone', 'u1', 'exec1')).rejects.toThrow('This event no longer exists');
    await expect(checkInAtDoor('e1', 'ghost', 'exec1')).rejects.toThrow('Unknown member');
    await expect(checkInAtDoor('e1', 'u1', '')).rejects.toThrow('Sign in again to check people in');
    expect([...store.keys()].filter((k) => k.includes('checkins'))).toEqual([]);
  });
  it('checkIn reports a member with no photo as a member', async () => {
    door({ 'users/u1': { name: 'Ann', photoPath: null } });
    expect((await checkIn('e1', 'u1', 'exec1')).outcome).toBe('member');
  });
});

describe('addNonMember', () => {
  it('counts up and down but never below zero', async () => {
    expect(await addNonMember('e1')).toBe(1);
    expect(await addNonMember('e1', -1)).toBe(0);
    expect(await addNonMember('e1', -1)).toBe(0);
    expect(store.get('events/e1')).toMatchObject({ nonMemberCount: 0 });
  });
  it('fails for an event that is gone', async () => {
    await expect(addNonMember('gone')).rejects.toThrow('This event no longer exists');
  });
});

describe('editing events', () => {
  it('creates and updates with a trimmed name', async () => {
    const id = await createEvent(' Gala ', '2026-11-01', 'exec1');
    expect(store.get(`events/${id}`)).toEqual({ name: 'Gala', date: '2026-11-01', createdBy: 'exec1', nonMemberCount: 0 });
    await updateEvent('e1', { name: ' Late night ', date: '2026-10-16' });
    expect(store.get('events/e1')).toEqual({ ...event, name: 'Late night', date: '2026-10-16' });
  });
  it.each(['2026-02-30', '2026-13-01', '10/15/2026', ''])('refuses the date %j', async (date) => {
    await expect(createEvent('Gala', date, 'exec1')).rejects.toThrow('Enter a real date');
    await expect(updateEvent('e1', { name: 'Gala', date })).rejects.toThrow('Enter a real date');
    expect(store.get('events/e1')).toEqual(event);
  });
  it('refuses a name that is blank or too long to store', async () => {
    await expect(createEvent('  ', '2026-11-01', 'exec1')).rejects.toThrow('Give the event a name');
    await expect(createEvent('x'.repeat(121), '2026-11-01', 'exec1')).rejects.toThrow('shorter name');
  });
  it('deletes the event with all its check-ins', async () => {
    for (let i = 0; i < 450; i++) store.set(`events/e1/checkins/p${i}`, {});
    await deleteEvent('e1');
    expect([...store.keys()].filter((k) => k.startsWith('events/'))).toEqual([]);
  });
  it('tells an exec who is not an owner why the event cannot be deleted, and keeps it', async () => {
    store.set(CHECKIN, {});
    transactions.fail = [Object.assign(new Error('denied'), { code: 'permission-denied' })];
    await expect(deleteEvent('e1')).rejects.toThrow('Only an owner can delete an event');
    expect(store.has('events/e1')).toBe(true);
  });
});

const list = (docs: object[], fromCache = false) => ({
  empty: docs.length === 0, docs: docs.map((d, i) => ({ id: `d${i}`, data: () => d })), metadata: { fromCache },
});
const one = (data: object | null, fromCache = false) => ({ exists: () => data !== null, data: () => data, metadata: { fromCache } });
const wait = (ms: number) => act(async () => void jest.advanceTimersByTime(ms));

test('useEvents: an empty offline list is still loading; an error recovers on its own', async () => {
  const { result } = await renderHook(() => useEvents());
  await act(async () => active('events')[0].next(list([], true)));
  expect(result.current).toEqual({ events: [], loaded: false, error: false });
  await act(async () => active('events')[0].error(new Error('unavailable')));
  expect(result.current).toEqual({ events: [], loaded: true, error: true });
  await wait(1000);
  await act(async () => active('events')[0].next(list([event])));
  expect(result.current).toEqual({ events: [{ ...event, id: 'd0' }], loaded: true, error: false });
});

test('useEvent tells loading, missing, error and ready apart, and starts over for another event', async () => {
  const { result, rerender } = await renderHook(({ id }: { id: string }) => useEvent(id), { initialProps: { id: 'e1' } });
  await act(async () => active('events/e1')[0].next(one(null, true)));
  expect(result.current.status).toBe('loading');
  await act(async () => active('events/e1')[0].next(one(null)));
  expect(result.current.status).toBe('missing');
  await act(async () => active('events/e1')[0].next(one(event)));
  expect(result.current).toEqual({ event: { ...event, id: 'e1' }, status: 'ready' });
  await act(async () => active('events/e1')[0].error(new Error('unavailable')));
  expect(result.current).toEqual({ event: { ...event, id: 'e1' }, status: 'error' });
  await rerender({ id: 'e2' });
  expect(result.current).toEqual({ event: null, status: 'loading' });
  expect(active('events/e1')).toHaveLength(0);
});

test('useAttendance is loading until both parts arrive, and flags a broken listener while keeping the list', async () => {
  const { result } = await renderHook(() => useAttendance('e1'));
  await act(async () => active('events/e1')[0].next(one({ ...event, nonMemberCount: 4 })));
  expect(result.current).toMatchObject({ loading: true, nonMemberCount: 4 });
  await act(async () => active('events/e1/checkins')[0].next(list([{ uid: 'u1' }])));
  expect(result.current).toMatchObject({ loading: false, error: false, missing: false, members: [{ uid: 'u1' }] });
  await act(async () => active('events/e1/checkins')[0].error(new Error('unavailable')));
  expect(result.current).toMatchObject({ error: true, members: [{ uid: 'u1' }] });
  await wait(1000);
  await act(async () => active('events/e1/checkins')[0].next(list([])));
  expect(result.current).toMatchObject({ error: false, members: [] });
});
