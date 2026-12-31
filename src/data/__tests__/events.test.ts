import { act, renderHook } from '@testing-library/react-native';
import { resetServerOffset } from '../../domain/serverClock';
import { active, NOW, resetFake, store, timestamp, transactions } from './fakeFirestore';
import {
  addNonMember, CHECKIN_CHANGED, checkInAtDoor, createEvent, deleteEvent, undoCheckIn, updateEvent, useAttendance,
  useEvent, useEvents,
} from '../events';
import { CACHE_GRACE_MS, NO_ANSWER_MS } from '../useLive';

jest.mock('firebase/functions', () => ({ httpsCallable: jest.fn() }));
jest.mock('firebase/firestore', () => jest.requireActual('./fakeFirestore').firestore);
jest.mock('../../firebase', () => ({ db: {}, functions: {} }));

const CHECKIN = 'events/e1/checkins/u1';
const COUNT = 'events/e1/counts/nonMembers';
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
});

describe('addNonMember', () => {
  it('counts up and down but never below zero', async () => {
    expect(await addNonMember('e1')).toBe(1);
    expect(await addNonMember('e1', -1)).toBe(0);
    expect(await addNonMember('e1', -1)).toBe(0);
    expect(store.get(COUNT)).toEqual({ count: 0 });
  });
  it('fails for an event that is gone', async () => {
    await expect(addNonMember('gone')).rejects.toThrow('This event no longer exists');
    expect([...store.keys()].filter((k) => k.includes('/counts/'))).toEqual([]);
  });
  it('starts from the number an old event has, and leaves the event alone', async () => {
    const old = { ...event, nonMemberCount: 7 };
    door({ 'events/e1': old });
    expect(await addNonMember('e1')).toBe(8);
    expect(store.get(COUNT)).toEqual({ count: 8 });
    expect(store.get('events/e1')).toEqual(old);
  });
  it('goes by the count document once there is one, even at zero', async () => {
    door({ 'events/e1': { ...event, nonMemberCount: 7 }, [COUNT]: { count: 0 } });
    expect(await addNonMember('e1', -1)).toBe(0);
    expect(transactions.writes).toEqual([0]);
    expect(await addNonMember('e1')).toBe(1);
  });
  it('counts from zero for an event with no number at all', async () => {
    const { nonMemberCount: _n, ...bare } = event;
    door({ 'events/e1': bare });
    expect(await addNonMember('e1', -1)).toBe(0);
    expect(store.has(COUNT)).toBe(false);
    expect(await addNonMember('e1')).toBe(1);
  });
  it('tries once more when refused, and only once', async () => {
    const denied = () => Object.assign(new Error('denied'), { code: 'permission-denied' });
    transactions.failSave = [denied()];
    expect(await addNonMember('e1')).toBe(1);
    transactions.failSave = [denied(), denied()];
    await expect(addNonMember('e1')).rejects.toThrow('denied');
    transactions.failSave = [new Error('boom')];
    await expect(addNonMember('e1')).rejects.toThrow('boom');
    expect(store.get(COUNT)).toEqual({ count: 1 });
  });
});

describe('undoCheckIn', () => {
  const at = (nanoseconds: number) => ({ seconds: 1_792_000_000, nanoseconds, toDate: () => NOW }) as any;
  const checkin = { uid: 'u1', name: 'Ann', scannedAt: at(123_999_000), scannedBy: 'exec1' };
  const LOG = 'events/e1/undoneCheckins/u1_1792000000123';
  const denied = () => Object.assign(new Error('denied'), { code: 'permission-denied' });
  const entries = () => [...store.keys()].filter((k) => k.includes('/undoneCheckins/'));
  beforeEach(() => void store.set(CHECKIN, checkin));

  it('swaps the check-in for an entry saying who scanned and who undid it', async () => {
    await undoCheckIn('e1', checkin, 'exec2');
    expect(store.has(CHECKIN)).toBe(false);
    expect(store.get(LOG)).toMatchObject({ ...checkin, undoneBy: 'exec2' });
    expect(store.get(LOG)!.undoneAt.toDate()).toEqual(NOW);
    expect(transactions.writes).toEqual([2]);
  });
  it('does nothing when it is already undone', async () => {
    store.delete(CHECKIN);
    await undoCheckIn('e1', checkin, 'exec2');
    expect(entries()).toEqual([]);
  });
  it.each([at(123_998_000), { ...at(123_999_000), seconds: 1_792_000_100 }])('leaves a different scan alone', async (scannedAt) => {
    await expect(undoCheckIn('e1', { uid: 'u1', scannedAt }, 'exec2')).rejects.toThrow(CHECKIN_CHANGED);
    expect(store.get(CHECKIN)).toBe(checkin);
    expect(entries()).toEqual([]);
  });
  it('tries once more when refused, and only once', async () => {
    transactions.failSave = [denied()];
    await undoCheckIn('e1', checkin, 'exec2');
    expect(store.has(LOG)).toBe(true);
    store.set(CHECKIN, checkin);
    transactions.failSave = [denied(), denied()];
    await expect(undoCheckIn('e1', checkin, 'exec2')).rejects.toThrow('denied');
    expect(store.has(CHECKIN)).toBe(true);
  });
  it('does not retry other failures, and needs a signed-in exec', async () => {
    transactions.failSave = [new Error('boom')];
    await expect(undoCheckIn('e1', checkin, 'exec2')).rejects.toThrow('boom');
    await expect(undoCheckIn('e1', checkin, '')).rejects.toThrow('Sign in again');
    expect(store.has(CHECKIN)).toBe(true);
  });
});

describe('deleting an event with undone check-ins', () => {
  const fill = (name: string, n: number) => {
    for (let i = 0; i < n; i++) store.set(`events/e1/${name}/p${i}`, {});
  };
  const left = () => [...store.keys()].filter((k) => k.startsWith('events/'));

  it('takes the entries with the event, never before it', async () => {
    fill('checkins', 450);
    fill('undoneCheckins', 450);
    await deleteEvent('e1');
    expect(left()).toEqual([]);
    expect(transactions.writes).toEqual([400, 402, 100]);
  });
  it('a failure before the event is gone can be finished by deleting again', async () => {
    fill('checkins', 450);
    fill('undoneCheckins', 10);
    transactions.fail = [null, new Error('offline')];
    await expect(deleteEvent('e1')).rejects.toThrow('offline');
    expect(store.has('events/e1')).toBe(true);
    expect(left().filter((k) => k.includes('undoneCheckins'))).toHaveLength(10);
    await deleteEvent('e1');
    expect(left()).toEqual([]);
  });
});

describe('editing events', () => {
  it('creates and updates with a trimmed name', async () => {
    const id = await createEvent(' Gala ', '2026-11-01', 'exec1');
    expect(store.get(`events/${id}`)).toEqual({ name: 'Gala', date: '2026-11-01', createdBy: 'exec1' });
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
  it('deletes the non-member count with the event', async () => {
    store.set(COUNT, { count: 3 });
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

describe('useEvents', () => {
  const row = { ...event, id: 'd0' };
  const send = (snap: ReturnType<typeof list>) => act(async () => active('events')[0].next(snap));

  it('an empty list from an offline phone is not "no events": it says offline and stops loading', async () => {
    const { result } = await renderHook(() => useEvents());
    await send(list([], true));
    expect(result.current).toEqual({ events: [], loaded: false, error: false, offline: false });
    await wait(CACHE_GRACE_MS);
    expect(result.current).toEqual({ events: [], loaded: true, error: false, offline: true });
    await send(list([event]));
    expect(result.current).toEqual({ events: [row], loaded: true, error: false, offline: false });
  });
  it('stops loading when nothing arrives at all', async () => {
    const { result } = await renderHook(() => useEvents());
    await wait(NO_ANSWER_MS - 1);
    expect(result.current).toMatchObject({ loaded: false, offline: false });
    await wait(1);
    expect(result.current).toMatchObject({ loaded: true, offline: true, error: false });
  });
  it('a loaded list that loses the network stays and turns offline; an empty one too', async () => {
    const { result } = await renderHook(() => useEvents());
    await send(list([event]));
    await send(list([event], true));
    await wait(CACHE_GRACE_MS);
    expect(result.current).toEqual({ events: [row], loaded: true, error: false, offline: true });
    await send(list([]));
    expect(result.current).toEqual({ events: [], loaded: true, error: false, offline: false });
    await send(list([], true));
    expect(result.current).toMatchObject({ loaded: true });
    await wait(CACHE_GRACE_MS);
    expect(result.current).toEqual({ events: [], loaded: true, error: false, offline: true });
  });
  it('does not flash offline while the server confirms a list already in memory', async () => {
    const seen: boolean[] = [];
    const { result } = await renderHook(() => {
      const r = useEvents();
      seen.push(r.offline);
      return r;
    });
    await send(list([event], true));
    expect(result.current).toMatchObject({ events: [row], loaded: true });
    await wait(300);
    await send(list([event]));
    await wait(NO_ANSWER_MS);
    expect(seen).not.toContain(true);
  });
  it('a refused listener is an error, and recovers on its own', async () => {
    const { result } = await renderHook(() => useEvents());
    await act(async () => active('events')[0].error(new Error('permission-denied')));
    expect(result.current).toMatchObject({ events: [], loaded: true, error: true });
    await wait(1000);
    await send(list([event]));
    expect(result.current).toEqual({ events: [row], loaded: true, error: false, offline: false });
  });
});

describe('useEvent', () => {
  const send = (snap: ReturnType<typeof one>) => act(async () => active('events/e1')[0].next(snap));
  const open = () => renderHook(({ id }: { id: string }) => useEvent(id), { initialProps: { id: 'e1' } });
  const row = { ...event, id: 'e1' };

  it('tells missing, ready and refused apart, and starts over for another event', async () => {
    const { result, rerender } = await open();
    expect(result.current).toEqual({ event: null, status: 'loading', offline: false });
    await send(one(null));
    expect(result.current.status).toBe('missing');
    await send(one(event));
    expect(result.current).toEqual({ event: row, status: 'ready', offline: false });
    await act(async () => active('events/e1')[0].error(new Error('permission-denied')));
    expect(result.current).toMatchObject({ event: row, status: 'error' });
    await rerender({ id: 'e2' });
    expect(result.current).toEqual({ event: null, status: 'loading', offline: false });
    expect(active('events/e1')).toHaveLength(0);
  });
  it('offline with nothing saved is an error, not "missing"', async () => {
    const { result } = await open();
    await send(one(null, true));
    expect(result.current.status).toBe('loading');
    await wait(CACHE_GRACE_MS);
    expect(result.current).toEqual({ event: null, status: 'error', offline: true });
  });
  it('an event that was loaded stays when the network drops', async () => {
    const { result } = await open();
    await send(one(event));
    await send(one(event, true));
    await wait(CACHE_GRACE_MS);
    expect(result.current).toEqual({ event: row, status: 'ready', offline: true });
  });
});

describe('useAttendance', () => {
  const sendEvent = (snap: ReturnType<typeof one>) => act(async () => active('events/e1')[0].next(snap));
  const sendCheckins = (snap: ReturnType<typeof list>) => act(async () => active('events/e1/checkins')[0].next(snap));

  it('is loading until both parts arrive, and flags a refused listener while keeping the list', async () => {
    const { result } = await renderHook(() => useAttendance('e1'));
    await sendEvent(one({ ...event, nonMemberCount: 4 }));
    await act(async () => active(COUNT)[0].next(one(null)));
    expect(result.current).toMatchObject({ loading: true, nonMemberCount: 4 });
    await sendCheckins(list([{ uid: 'u1' }]));
    expect(result.current).toMatchObject({ loading: false, error: false, offline: false, missing: false, members: [{ uid: 'u1' }] });
    await act(async () => active('events/e1/checkins')[0].error(new Error('permission-denied')));
    expect(result.current).toMatchObject({ error: true, members: [{ uid: 'u1' }] });
    await wait(1000);
    await sendCheckins(list([]));
    expect(result.current).toMatchObject({ error: false, members: [] });
  });
  it('keeps the counts and says offline when the network drops', async () => {
    const { result } = await renderHook(() => useAttendance('e1'));
    await sendEvent(one(event));
    await sendCheckins(list([{ uid: 'u1' }]));
    await sendCheckins(list([{ uid: 'u1' }], true));
    await wait(CACHE_GRACE_MS);
    expect(result.current).toMatchObject({ loading: false, error: false, offline: true, members: [{ uid: 'u1' }] });
  });
  it('stops loading when nothing arrives', async () => {
    const { result } = await renderHook(() => useAttendance('e1'));
    await wait(NO_ANSWER_MS);
    expect(result.current).toMatchObject({ loading: false, error: false, offline: true, missing: false, event: null });
  });
});

describe('the non-member count on screen', () => {
  const sendEvent = (snap: ReturnType<typeof one>) => act(async () => active('events/e1')[0].next(snap));
  const sendCount = (snap: ReturnType<typeof one>) => act(async () => active(COUNT)[0].next(snap));
  const old = { ...event, nonMemberCount: 7 };

  type Hook = () => { event: unknown; nonMemberCount: number | undefined; offline: boolean };
  describe.each<[string, Hook]>([
    ['useEvent', () => useEvent('e1')],
    ['useAttendance', () => useAttendance('e1')],
  ])('from %s', (_name, hook) => {
    it('is the count document, whatever number the event still has', async () => {
      const { result } = await renderHook(hook);
      await sendEvent(one(old));
      expect(result.current.nonMemberCount).toBeUndefined();
      await sendCount(one({ count: 9 }));
      expect(result.current.nonMemberCount).toBe(9);
      await sendCount(one({ count: 0 }));
      expect(result.current.nonMemberCount).toBe(0);
    });
    it('is the old number, or 0, only once the server says there is no document', async () => {
      const { result } = await renderHook(hook);
      await sendEvent(one(old));
      await sendCount(one(null, true));
      expect(result.current.nonMemberCount).toBeUndefined();
      await wait(CACHE_GRACE_MS);
      expect(result.current.nonMemberCount).toBeUndefined();
      await sendCount(one(null));
      expect(result.current.nonMemberCount).toBe(7);
      const { nonMemberCount: _n, ...bare } = event;
      await sendEvent(one(bare));
      expect(result.current.nonMemberCount).toBe(0);
    });
    it('stays when the network drops', async () => {
      const { result } = await renderHook(hook);
      await sendEvent(one(old));
      await sendCount(one({ count: 9 }));
      await sendCount(one({ count: 9 }, true));
      await sendEvent(one(old, true));
      await wait(CACHE_GRACE_MS);
      expect(result.current).toMatchObject({ offline: true, nonMemberCount: 9 });
    });
    it('is unknown while its listener is refused, and the event still shows', async () => {
      const { result } = await renderHook(hook);
      await sendEvent(one(old));
      await sendCount(one({ count: 9 }));
      await act(async () => active(COUNT)[0].error(new Error('permission-denied')));
      expect(result.current.nonMemberCount).toBeUndefined();
      expect(result.current.event).toMatchObject({ name: 'Night' });
      expect(result.current).not.toMatchObject({ status: 'error' });
      expect(result.current).not.toMatchObject({ error: true });
      await wait(1000);
      await sendCount(one({ count: 10 }));
      expect(result.current.nonMemberCount).toBe(10);
    });
  });
});
