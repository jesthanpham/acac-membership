import { assertFails, assertSucceeds, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  deleteDoc, deleteField, doc, getDoc, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch,
} from 'firebase/firestore';
import { membershipYear } from '../../src/domain/membershipYear';
import { makeEnv, memberUser } from './helpers';

jest.mock('../../src/firebase', () => ({
  get db() {
    return (global as any).__execDb;
  },
  functions: {},
}));
/** Run once, after the app's next transaction has read and before it writes. */
let mockBeforeCommit: (() => Promise<unknown>) | null = null;
/** How many times each transaction's body ran, in the order they started. */
let mockRuns: number[] = [];
jest.mock('firebase/firestore', () => {
  const actual = jest.requireActual('firebase/firestore');
  return {
    ...actual,
    runTransaction: (db: unknown, update: (tx: unknown) => Promise<unknown>) => {
      const i = mockRuns.push(0) - 1;
      return actual.runTransaction(db, async (tx: unknown) => {
        mockRuns[i]++;
        const result = await update(tx);
        const change = mockBeforeCommit;
        mockBeforeCommit = null;
        await change?.();
        return result;
      });
    },
  };
});
import { addNonMember, checkInAtDoor, deleteEvent, updateEvent } from '../../src/data/events';

let env: RulesTestEnvironment;
const year = membershipYear(new Date());
const COUNT = 'events/e1/counts/nonMembers';
const night = { name: 'Night', date: '2026-10-01', createdBy: 'exec1' };

const as = (uid: string) => env.authenticatedContext(uid, { email: `${uid}@example.com` }).firestore();
/** Act as this person in src/data too. One phone each, as a retried transaction must get the same one back. */
let phones: Record<string, ReturnType<typeof as>> = {};
const signIn = (uid: string) => ((global as any).__execDb = phones[uid] ??= as(uid));
const seed = (...docs: [string, object][]) =>
  env.withSecurityRulesDisabled(async (ctx) => {
    for (const [path, data] of docs) await setDoc(doc(ctx.firestore(), path), data);
  });
const read = async (path: string) => {
  let data: any;
  await env.withSecurityRulesDisabled(async (ctx) => {
    data = (await getDoc(doc(ctx.firestore(), path))).data();
  });
  return data;
};

beforeAll(async () => {
  env = await makeEnv();
});
afterAll(async () => {
  await env.cleanup();
});
beforeEach(async () => {
  mockBeforeCommit = null;
  mockRuns = [];
  phones = {};
  await env.clearFirestore();
  await seed(
    ['users/exec1', memberUser('exec1', { role: 'exec' })],
    ['users/exec2', memberUser('exec2', { role: 'exec' })],
    ['users/boss', memberUser('boss', { role: 'owner' })],
    ['users/alice', memberUser('alice', { name: 'Alice Wu', photoPath: 'photos/alice/1.jpg' })],
    [`memberships/${year}_alice`, { uid: 'alice', year, method: 'cash', markedBy: 'exec1', paidAt: Timestamp.now() }],
    // As events were made before the count moved.
    ['events/e1', { ...night, nonMemberCount: 7 }],
  );
  signIn('exec1');
});

/** exec2 does something on their own phone while exec1's transaction is between its reads and its save. */
const meanwhile = (what: () => Promise<unknown>) => {
  mockBeforeCommit = async () => {
    signIn('exec2');
    await what();
    signIn('exec1');
  };
};

describe('+1 and check-in at the same time', () => {
  it('a +1 during a check-in does not make the check-in start over', async () => {
    meanwhile(() => addNonMember('e1'));
    expect((await checkInAtDoor('e1', 'alice', 'exec1')).outcome).toBe('member');
    expect(mockRuns).toEqual([1, 1]);
    expect(await addNonMember('e1', -1)).toBe(7);
  });

  it('a check-in during a +1 does not make the +1 start over', async () => {
    meanwhile(() => checkInAtDoor('e1', 'alice', 'exec2'));
    expect(await addNonMember('e1')).toBe(8);
    expect(mockRuns).toEqual([1, 1]);
  });
});

describe('two execs counting', () => {
  it('a first tap that lands during another first tap loses neither', async () => {
    meanwhile(() => addNonMember('e1'));
    expect(await addNonMember('e1')).toBe(9);
    expect(await read(COUNT)).toEqual({ count: 9 });
  });

  it('first taps at the very same moment both count', async () => {
    for (let i = 0; i < 15; i++) {
      await seed([`events/first${i}`, { ...night, nonMemberCount: 7 }]);
      const one = addNonMember(`first${i}`);
      signIn('exec2');
      const two = addNonMember(`first${i}`);
      signIn('exec1');
      expect((await Promise.all([one, two])).sort()).toEqual([8, 9]);
      expect(await read(`events/first${i}/counts/nonMembers`)).toEqual({ count: 9 });
    }
  }, 60_000);

  it('later taps at the same moment both count', async () => {
    await addNonMember('e1');
    for (let i = 0; i < 10; i++) {
      const one = addNonMember('e1');
      signIn('exec2');
      const two = addNonMember('e1');
      signIn('exec1');
      await Promise.all([one, two]);
    }
    expect(await read(COUNT)).toEqual({ count: 28 });
  }, 60_000);

  it('never goes below 0, from the old number or from the new one', async () => {
    await seed(['events/e1', { ...night, nonMemberCount: 1 }]);
    expect(await addNonMember('e1', -1)).toBe(0);
    expect(await addNonMember('e1', -1)).toBe(0);
    expect(await read(COUNT)).toEqual({ count: 0 });
    expect(await read('events/e1')).toEqual({ ...night, nonMemberCount: 1 });
  });
});

describe('the count document rules', () => {
  const put = (who: string, data: object, path = COUNT) => setDoc(doc(as(who), path), data);

  it('execs and owners read, create and update it', async () => {
    await assertSucceeds(getDoc(doc(as('exec1'), COUNT)));
    await assertSucceeds(put('exec1', { count: 8 }));
    await assertSucceeds(put('boss', { count: 0 }));
    await assertSucceeds(getDoc(doc(as('exec2'), COUNT)));
  });

  it('members and signed-out people cannot read or write it', async () => {
    await assertFails(getDoc(doc(as('alice'), COUNT)));
    await assertFails(put('alice', { count: 1 }));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), COUNT)));
    await seed([COUNT, { count: 3 }]);
    await assertFails(put('alice', { count: 4 }));
    await assertFails(deleteDoc(doc(as('alice'), COUNT)));
  });

  it.each([{ count: -1 }, { count: 1.5 }, { count: '2' }, { count: null }, {}, { count: 1, extra: 1 }, { total: 1 }])(
    'refuses %p, new or over a count',
    async (data) => {
      await assertFails(put('exec1', data));
      await seed([COUNT, { count: 3 }]);
      await assertFails(put('exec1', data));
    },
  );

  it('takes only that one document, and only for an event that exists', async () => {
    await assertFails(put('exec1', { count: 1 }, 'events/e1/counts/other'));
    await assertFails(put('exec1', { count: 1 }, 'events/gone/counts/nonMembers'));
    const db = as('boss');
    const batch = writeBatch(db);
    batch.delete(doc(db, 'events/e1'));
    batch.set(doc(db, COUNT), { count: 1 });
    await assertFails(batch.commit());
  });

  it('is deleted only by an owner, and only as the event goes or afterwards', async () => {
    await seed([COUNT, { count: 3 }]);
    await assertFails(deleteDoc(doc(as('exec1'), COUNT)));
    await assertFails(deleteDoc(doc(as('boss'), COUNT)));
    const db = as('exec1');
    const batch = writeBatch(db);
    batch.delete(doc(db, COUNT));
    batch.delete(doc(db, 'events/e1'));
    await assertFails(batch.commit());
    await assertSucceeds(deleteDoc(doc(as('boss'), 'events/e1')));
    await assertFails(deleteDoc(doc(as('exec1'), COUNT)));
    await assertSucceeds(deleteDoc(doc(as('boss'), COUNT)));
  });

  it('deleteEvent takes it with the event', async () => {
    await addNonMember('e1');
    signIn('boss');
    await deleteEvent('e1');
    expect(await read('events/e1')).toBeUndefined();
    expect(await read(COUNT)).toBeUndefined();
  });

  it('the name and date of an old event can still be edited', async () => {
    signIn('boss');
    await updateEvent('e1', { name: 'Late night', date: '2026-10-02' });
    expect(await read('events/e1')).toEqual({ ...night, name: 'Late night', date: '2026-10-02', nonMemberCount: 7 });
  });
});

describe('a phone still on the old app', () => {
  const create = (data: object) => setDoc(doc(as('boss'), 'events/new'), { ...night, createdBy: 'boss', ...data });

  it('can make an event with a count of 0, and no other count', async () => {
    await assertFails(create({ nonMemberCount: 5 }));
    await assertSucceeds(create({ nonMemberCount: 0 }));
  });

  it('cannot change, add or remove the number on an event, so its +1 shows an error', async () => {
    const ref = doc(as('boss'), 'events/e1');
    await assertFails(updateDoc(ref, { nonMemberCount: 8 }));
    await assertFails(updateDoc(ref, { nonMemberCount: deleteField() }));
    await seed(['events/e2', night]);
    await assertFails(updateDoc(doc(as('boss'), 'events/e2'), { nonMemberCount: 1 }));
    await assertSucceeds(updateDoc(ref, { name: 'Renamed', date: '2026-10-02' }));
  });

  it('can still check people in', async () => {
    await assertSucceeds(setDoc(doc(as('exec1'), 'events/e1/checkins/alice'), {
      uid: 'alice', name: 'Alice Wu', scannedAt: serverTimestamp(), scannedBy: 'exec1',
    }));
  });

  it('deleting an event leaves the count behind, which can still be removed', async () => {
    await addNonMember('e1');
    await assertSucceeds(deleteDoc(doc(as('boss'), 'events/e1')));
    expect(await read(COUNT)).toEqual({ count: 8 });
    signIn('boss');
    await deleteEvent('e1');
    expect(await read(COUNT)).toBeUndefined();
  });
});
