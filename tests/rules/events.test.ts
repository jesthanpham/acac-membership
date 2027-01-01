import { assertFails, assertSucceeds, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection, deleteDoc, doc, getCountFromServer, getDoc, getDocs, serverTimestamp, setDoc, Timestamp, updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { makeEnv, memberUser } from './helpers';

jest.mock('../../src/firebase', () => ({
  get db() {
    return (global as any).__execDb;
  },
  functions: {},
}));
import { addNonMember, CHECKIN_CHANGED, checkInAtDoor, createEvent as createAsSignedIn, deleteEvent, undoCheckIn } from '../../src/data/events';
import { membershipYear } from '../../src/domain/membershipYear';

let env: RulesTestEnvironment;
const year = membershipYear(new Date());

beforeAll(async () => {
  env = await makeEnv();
});
afterAll(async () => {
  await env.cleanup();
});
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users/exec1'), memberUser('exec1', { role: 'exec' }));
    await setDoc(doc(db, 'users/owner1'), memberUser('owner1', { role: 'owner' }));
    await setDoc(doc(db, 'users/alice'), memberUser('alice', { name: 'Alice Wu', photoPath: 'photos/alice/1.jpg' }));
    await setDoc(doc(db, 'users/bob'), memberUser('bob', { name: 'Bob' }));
    await setDoc(doc(db, 'users/carol'), memberUser('carol', { name: 'Carol' }));
    await setDoc(doc(db, `memberships/${year}_alice`), { uid: 'alice', year, method: 'cash', markedBy: 'exec1', paidAt: Timestamp.now() });
    await setDoc(doc(db, 'memberships/2019-20_carol'), { uid: 'carol', year: '2019-20', method: 'cash', markedBy: 'exec1', paidAt: Timestamp.now() });
  });
  (global as any).__execDb = env.authenticatedContext('exec1', { email: 'exec1@example.com' }).firestore();
});

/** Only owners make events; the rest of the file runs as an exec. */
const createEvent = async (name: string, date: string) => {
  const before = (global as any).__execDb;
  (global as any).__execDb = env.authenticatedContext('owner1', { email: 'owner1@example.com' }).firestore();
  try {
    return await createAsSignedIn(name, date, 'owner1');
  } finally {
    (global as any).__execDb = before;
  }
};

const checkins = async (eventId: string) => {
  let n = -1;
  await env.withSecurityRulesDisabled(async (ctx) => {
    n = (await getDocs(collection(ctx.firestore(), `events/${eventId}/checkins`))).size;
  });
  return n;
};

describe('events data against the rules', () => {
  it('createEvent writes the event with no non-member count on it', async () => {
    const id = await createEvent('Welcome Night', '2026-09-10');
    await env.withSecurityRulesDisabled(async (ctx) => {
      expect((await getDoc(doc(ctx.firestore(), `events/${id}`))).data()).toEqual({
        name: 'Welcome Night', date: '2026-09-10', createdBy: 'owner1',
      });
    });
  });

  it('checkInAtDoor of an active member writes the check-in', async () => {
    const id = await createEvent('E', '2026-09-10');
    const res = await checkInAtDoor(id, 'alice', 'exec1');
    expect(res.outcome).toBe('member');
    expect(res.member).toMatchObject({ uid: 'alice', name: 'Alice Wu' });
    expect(await checkins(id)).toBe(1);
    await env.withSecurityRulesDisabled(async (ctx) => {
      expect((await getDoc(doc(ctx.firestore(), `events/${id}/checkins/alice`))).data()).toMatchObject({
        uid: 'alice', name: 'Alice Wu', scannedBy: 'exec1',
      });
    });
  });

  it('a second scan is a duplicate with firstScannedAt and still one doc', async () => {
    const id = await createEvent('E', '2026-09-10');
    await checkInAtDoor(id, 'alice', 'exec1');
    const res = await checkInAtDoor(id, 'alice', 'exec1');
    expect(res.outcome).toBe('duplicate');
    expect(res.firstScannedAt).toBeInstanceOf(Date);
    expect(await checkins(id)).toBe(1);
  });

  it('two concurrent scans give exactly one check-in', async () => {
    const id = await createEvent('E', '2026-09-10');
    const [a, b] = await Promise.all([checkInAtDoor(id, 'alice', 'exec1'), checkInAtDoor(id, 'alice', 'exec1')]);
    expect([a.outcome, b.outcome].sort()).toEqual(['duplicate', 'member']);
    expect(await checkins(id)).toBe(1);
  });

  it('scans of the same card at the same moment never end in an error', async () => {
    for (let i = 0; i < 10; i++) {
      const id = await createEvent('E', '2026-09-10');
      const outcomes = (await Promise.all([1, 2, 3].map(() => checkInAtDoor(id, 'alice', 'exec1')))).map((r) => r.outcome);
      expect(outcomes.sort()).toEqual(['duplicate', 'duplicate', 'member']);
    }
  }, 30_000);

  it('pending and expired members are not-member and nothing is written', async () => {
    const id = await createEvent('E', '2026-09-10');
    expect((await checkInAtDoor(id, 'bob', 'exec1')).outcome).toBe('not-member');
    expect((await checkInAtDoor(id, 'carol', 'exec1')).outcome).toBe('not-member');
    expect(await checkins(id)).toBe(0);
  });

  it('a paid member with no approved photo is checked in and flagged; a voided payment is not paid', async () => {
    const id = await createEvent('E', '2026-09-10');
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users/alice'), { photoPath: null }, { merge: true });
    });
    expect((await checkInAtDoor(id, 'alice', 'exec1')).outcome).toBe('member-no-photo');
    expect(await checkins(id)).toBe(1);
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `memberships/${year}_bob`), { uid: 'bob', year, method: 'cash', markedBy: 'exec1', paidAt: Timestamp.now(), voidedAt: Timestamp.now(), voidedBy: 'exec1' });
    });
    expect((await checkInAtDoor(id, 'bob', 'exec1')).outcome).toBe('not-member');
    expect(await checkins(id)).toBe(1);
  });

  it('a check-in for a missing event throws and writes nothing', async () => {
    await expect(checkInAtDoor('nope', 'alice', 'exec1')).rejects.toThrow('This event no longer exists');
    expect(await checkins('nope')).toBe(0);
  });

  it('an unknown member throws', async () => {
    const id = await createEvent('E', '2026-09-10');
    await expect(checkInAtDoor(id, 'ghost', 'exec1')).rejects.toThrow('Unknown member');
  });

  it('addNonMember twice makes the count 2', async () => {
    const id = await createEvent('E', '2026-09-10');
    await addNonMember(id);
    await addNonMember(id);
    await env.withSecurityRulesDisabled(async (ctx) => {
      expect((await getDoc(doc(ctx.firestore(), `events/${id}/counts/nonMembers`))).data()).toEqual({ count: 2 });
    });
    expect(await addNonMember(id, -1)).toBe(1);
    expect(await addNonMember(id, -1)).toBe(0);
    expect(await addNonMember(id, -1)).toBe(0);
  });
});

describe('undoing a check-in against the rules', () => {
  const as = (uid: string) => env.authenticatedContext(uid, { email: `${uid}@example.com` }).firestore();
  /** Act as this person in src/data too. */
  const signIn = (uid: string) => ((global as any).__execDb = as(uid));
  const read = async (path: string) => {
    let data: any;
    await env.withSecurityRulesDisabled(async (ctx) => {
      data = (await getDoc(doc(ctx.firestore(), path))).data();
    });
    return data;
  };
  const list = async (path: string) => {
    let docs: { id: string; data: any }[] = [];
    await env.withSecurityRulesDisabled(async (ctx) => {
      docs = (await getDocs(collection(ctx.firestore(), path))).docs.map((d) => ({ id: d.id, data: d.data() }));
    });
    return docs;
  };
  const logs = (eventId: string) => list(`events/${eventId}/undoneCheckins`);
  /** Written directly, many at a time, without the rules. */
  const seed = (paths: [string, object][]) =>
    env.withSecurityRulesDisabled(async (ctx) => {
      for (let i = 0; i < paths.length; i += 400) {
        const batch = writeBatch(ctx.firestore());
        paths.slice(i, i + 400).forEach(([path, data]) => batch.set(doc(ctx.firestore(), path), data));
        await batch.commit();
      }
    });
  const millis = (t: Timestamp) => t.seconds * 1000 + Math.floor(t.nanoseconds / 1e6);

  beforeEach(async () => {
    await seed([
      ['users/exec2', memberUser('exec2', { role: 'exec' })],
      ['users/boss', memberUser('boss', { role: 'owner' })],
      ['users/mallory', memberUser('mallory')],
    ]);
  });

  /** An event with alice checked in by exec1. */
  async function scanned() {
    const id = await createEvent('E', '2026-09-10');
    await checkInAtDoor(id, 'alice', 'exec1');
    const checkin = await read(`events/${id}/checkins/alice`);
    return { id, checkin };
  }

  it('takes the check-in away, records who did it, and the member can be scanned again', async () => {
    const { id, checkin } = await scanned();
    signIn('exec2');
    await undoCheckIn(id, checkin, 'exec2');
    expect(await read(`events/${id}/checkins/alice`)).toBeUndefined();
    const [log, ...others] = await logs(id);
    expect(others).toEqual([]);
    expect(log.id).toBe(`alice_${millis(checkin.scannedAt)}`);
    expect(log.data).toEqual({
      uid: 'alice', name: 'Alice Wu', scannedAt: checkin.scannedAt, scannedBy: 'exec1', undoneBy: 'exec2', undoneAt: expect.any(Timestamp),
    });
    const counted = () => getCountFromServer(collection(as('exec1'), 'events', id, 'checkins')).then((s) => s.data().count);
    expect(await counted()).toBe(0);
    // The phone that scanned them first gets the green screen again.
    signIn('exec1');
    expect((await checkInAtDoor(id, 'alice', 'exec1')).outcome).toBe('member');
    expect(await counted()).toBe(1);
    expect((await logs(id)).length).toBe(1);
    // and it can be undone again, as a second entry
    await undoCheckIn(id, await read(`events/${id}/checkins/alice`), 'exec1');
    expect((await logs(id)).length).toBe(2);
    expect(await counted()).toBe(0);
  });

  it.each([0, 1000, 123456000, 999999000])('the app and the rules agree on the entry ID for %d nanoseconds', async (nanos) => {
    const id = await createEvent('E', '2026-09-10');
    const scannedAt = new Timestamp(1_789_000_000, nanos);
    await seed([[`events/${id}/checkins/alice`, { uid: 'alice', name: 'Alice Wu', scannedAt, scannedBy: 'exec1' }]]);
    await undoCheckIn(id, { uid: 'alice', scannedAt }, 'exec1');
    expect((await logs(id)).map((l) => l.id)).toEqual([`alice_${1_789_000_000_000 + Math.floor(nanos / 1e6)}`]);
  });

  it('two undos of one check-in at once both succeed, with one entry', async () => {
    for (let i = 0; i < 10; i++) {
      const { id, checkin } = await scanned();
      await Promise.all([undoCheckIn(id, checkin, 'exec1'), undoCheckIn(id, checkin, 'exec1')]);
      expect(await read(`events/${id}/checkins/alice`)).toBeUndefined();
      expect((await logs(id)).length).toBe(1);
    }
  }, 60_000);

  it('a second exec undoing at the same moment leaves exactly one entry, and the app sees no error', async () => {
    for (let i = 0; i < 10; i++) {
      const { id, checkin } = await scanned();
      // exec2's phone: the same two writes the app makes, from another client. It may lose the race.
      const [mine, theirs] = await Promise.allSettled([undoCheckIn(id, checkin, 'exec1'), write('exec2', id, checkin)]);
      expect(mine.status).toBe('fulfilled');
      if (theirs.status === 'rejected') expect(theirs.reason).toMatchObject({ code: 'permission-denied' });
      expect(await read(`events/${id}/checkins/alice`)).toBeUndefined();
      expect((await logs(id)).length).toBe(1);
    }
  }, 60_000);

  it('leaves a newer check-in alone', async () => {
    const { id, checkin } = await scanned();
    await undoCheckIn(id, checkin, 'exec1');
    await checkInAtDoor(id, 'alice', 'exec1');
    await expect(undoCheckIn(id, checkin, 'exec1')).rejects.toThrow(CHECKIN_CHANGED);
    expect(await read(`events/${id}/checkins/alice`)).toBeDefined();
    expect((await logs(id)).length).toBe(1);
  });

  type Change = { logId?: string; data?: Record<string, unknown>; drop?: string; keepCheckin?: boolean; noLog?: boolean };
  /** The two writes of an undo by hand, as `who`, with something wrong with them. */
  function write(who: string, id: string, checkin: any, { logId, data, drop, keepCheckin, noLog }: Change = {}) {
    const db = as(who);
    const batch = writeBatch(db);
    const entry: Record<string, unknown> = {
      uid: checkin.uid, name: checkin.name, scannedAt: checkin.scannedAt, scannedBy: checkin.scannedBy,
      undoneBy: who, undoneAt: serverTimestamp(), ...data,
    };
    if (drop) delete entry[drop];
    if (!noLog) batch.set(doc(db, `events/${id}/undoneCheckins/${logId ?? `${checkin.uid}_${millis(checkin.scannedAt)}`}`), entry);
    if (!keepCheckin) batch.delete(doc(db, `events/${id}/checkins/alice`));
    return batch.commit();
  }

  it('an exec can do the two writes, and only the two together', async () => {
    const { id, checkin } = await scanned();
    await assertFails(write('exec1', id, checkin, { noLog: true }));
    await assertFails(deleteDoc(doc(as('exec1'), `events/${id}/checkins/alice`)));
    await assertFails(write('exec1', id, checkin, { keepCheckin: true }));
    await assertSucceeds(write('exec2', id, checkin));
  });

  it.each<[string, Change]>([
    ['another ID', { logId: 'alice_1' }],
    ['another uid', { data: { uid: 'bob' } }],
    ['another name', { data: { name: 'Someone Else' } }],
    ['another scan time', { data: { scannedAt: Timestamp.fromMillis(0) } }],
    ['another scanner', { data: { scannedBy: 'exec2' } }],
    ['someone else as the undoer', { data: { undoneBy: 'exec2' } }],
    ['a made-up undo time', { data: { undoneAt: Timestamp.fromMillis(0) } }],
    ['an extra field', { data: { note: 'x' } }],
    ['a missing field', { drop: 'scannedBy' }],
  ])('refuses a log entry with %s', async (_what, change) => {
    const { id, checkin } = await scanned();
    await assertFails(write('exec1', id, checkin, change));
    await assertFails(write('exec1', id, checkin, { ...change, keepCheckin: true }));
    expect(await read(`events/${id}/checkins/alice`)).toBeDefined();
    expect(await logs(id)).toEqual([]);
  });

  it('an entry cannot be used a second time', async () => {
    const { id, checkin } = await scanned();
    await seed([[`events/${id}/undoneCheckins/alice_${millis(checkin.scannedAt)}`, { ...checkin, undoneBy: 'exec1', undoneAt: Timestamp.now() }]]);
    await assertFails(write('exec1', id, checkin, { noLog: true }));
    await assertFails(write('exec1', id, checkin));
    expect(await read(`events/${id}/checkins/alice`)).toBeDefined();
  });

  it('members can neither undo nor read the entries', async () => {
    const { id, checkin } = await scanned();
    for (const who of ['alice', 'mallory']) {
      await assertFails(write(who, id, checkin));
      signIn(who);
      await expect(undoCheckIn(id, checkin, who)).rejects.toMatchObject({ code: 'permission-denied' });
    }
    expect(await read(`events/${id}/checkins/alice`)).toBeDefined();
    await assertSucceeds(write('exec1', id, checkin));
    for (const who of ['alice', 'mallory']) await assertFails(getDocs(collection(as(who), 'events', id, 'undoneCheckins')));
    await assertSucceeds(getDocs(collection(as('exec2'), 'events', id, 'undoneCheckins')));
  });

  it('nobody can edit an entry, and only an owner deleting the event can delete one', async () => {
    const { id, checkin } = await scanned();
    await undoCheckIn(id, checkin, 'exec1');
    const path = `events/${id}/undoneCheckins/${(await logs(id))[0].id}`;
    for (const who of ['exec1', 'boss']) {
      await assertFails(updateDoc(doc(as(who), path), { undoneBy: who }));
      await assertFails(updateDoc(doc(as(who), path), { name: 'Nobody' }));
      await assertFails(setDoc(doc(as(who), path), { ...checkin, undoneBy: who, undoneAt: serverTimestamp() }));
      await assertFails(deleteDoc(doc(as(who), path)));
    }
    const db = as('exec1');
    const batch = writeBatch(db);
    batch.delete(doc(db, path));
    batch.delete(doc(db, `events/${id}`));
    await assertFails(batch.commit());
    await assertSucceeds(deleteDoc(doc(as('boss'), `events/${id}`)));
    await assertFails(deleteDoc(doc(as('exec1'), path)));
    await assertSucceeds(deleteDoc(doc(as('boss'), path)));
  });

  it('an owner deletes an event with its entries, and an exec still cannot', async () => {
    const { id, checkin } = await scanned();
    await undoCheckIn(id, checkin, 'exec1');
    await expect(deleteEvent(id)).rejects.toThrow('Only an owner can delete an event');
    await checkInAtDoor(id, 'alice', 'exec1');
    await expect(deleteEvent(id)).rejects.toThrow('Only an owner can delete an event');
    signIn('boss');
    await deleteEvent(id);
    expect(await read(`events/${id}`)).toBeUndefined();
    expect(await logs(id)).toEqual([]);
    expect(await checkins(id)).toBe(0);
  });

  it.each([[450, 450], [0, 900], [400, 1]])('deletes %d check-ins and %d entries, more than one group holds', async (nCheckins, nLogs) => {
    const id = await createEvent('E', '2026-09-10');
    await seed([
      ...Array.from({ length: nCheckins }, (_, i): [string, object] => [`events/${id}/checkins/p${i}`, { uid: `p${i}` }]),
      ...Array.from({ length: nLogs }, (_, i): [string, object] => [`events/${id}/undoneCheckins/p${i}_1`, { uid: `p${i}` }]),
    ]);
    signIn('boss');
    await deleteEvent(id);
    expect(await read(`events/${id}`)).toBeUndefined();
    expect(await checkins(id)).toBe(0);
    expect(await logs(id)).toEqual([]);
  }, 60_000);

  it('a phone on the old app deleting an event leaves its entries behind, which can still be removed', async () => {
    const { id, checkin } = await scanned();
    await undoCheckIn(id, checkin, 'exec1');
    await checkInAtDoor(id, 'alice', 'exec1');
    // The old deleteEvent: the check-ins and the event, nothing else.
    const db = as('boss');
    const batch = writeBatch(db);
    batch.delete(doc(db, `events/${id}/checkins/alice`));
    batch.delete(doc(db, `events/${id}`));
    await assertSucceeds(batch.commit());
    expect((await logs(id)).length).toBe(1);
    signIn('boss');
    await deleteEvent(id);
    expect(await logs(id)).toEqual([]);
  });
});
