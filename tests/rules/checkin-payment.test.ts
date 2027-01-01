import { assertFails, assertSucceeds, initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, Timestamp, writeBatch } from 'firebase/firestore';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { membershipYear, shiftYear } from '../../src/domain/membershipYear';
import { makeEnv, memberUser } from './helpers';

jest.mock('../../src/firebase', () => ({
  get db() {
    return (global as any).__execDb;
  },
  functions: {},
}));
/** Run once, after the app's next transaction has read and before it writes. */
let mockBeforeCommit: (() => Promise<unknown>) | null = null;
jest.mock('firebase/firestore', () => {
  const actual = jest.requireActual('firebase/firestore');
  return {
    ...actual,
    runTransaction: (db: unknown, update: (tx: unknown) => Promise<unknown>) =>
      actual.runTransaction(db, async (tx: unknown) => {
        const result = await update(tx);
        const change = mockBeforeCommit;
        mockBeforeCommit = null;
        await change?.();
        return result;
      }),
  };
});
import { checkInAtDoor, deleteEvent, undoCheckIn } from '../../src/data/events';

let env: RulesTestEnvironment;
const year = membershipYear(new Date());

const payment = (uid: string, y: string, extra: Record<string, unknown> = {}) => ({
  uid, year: y, method: 'cash', markedBy: 'exec1', paidAt: Timestamp.now(), ...extra,
});
const UNDONE = { voidedAt: Timestamp.now(), voidedBy: 'exec1' };

const seedIn = (e: RulesTestEnvironment, docs: [string, object][]) =>
  e.withSecurityRulesDisabled(async (ctx) => {
    for (const [path, data] of docs) await setDoc(doc(ctx.firestore(), path), data);
  });
const seed = (...docs: [string, object][]) => seedIn(env, docs);
const PEOPLE: [string, object][] = [
  ['users/exec1', memberUser('exec1', { role: 'exec' })],
  ['users/boss', memberUser('boss', { role: 'owner' })],
  ['users/alice', memberUser('alice', { name: 'Alice Wu' })],
  ['users/bob', memberUser('bob', { name: 'Bob' })],
  ['events/e1', { name: 'Night', date: '2026-10-01', createdBy: 'exec1', nonMemberCount: 0 }],
];

const as = (uid: string) => env.authenticatedContext(uid, { email: `${uid}@example.com` }).firestore();
/** The write every version of the app makes, old ones included. */
const checkIn = (who: string, uid: string, name: string, e: RulesTestEnvironment = env) =>
  setDoc(doc(e.authenticatedContext(who, { email: `${who}@example.com` }).firestore(), `events/e1/checkins/${uid}`), {
    uid, name, scannedAt: serverTimestamp(), scannedBy: who,
  });

beforeAll(async () => {
  env = await makeEnv();
});
afterAll(async () => {
  await env.cleanup();
});
beforeEach(async () => {
  mockBeforeCommit = null;
  await env.clearFirestore();
  await seed(...PEOPLE);
  (global as any).__execDb = as('exec1');
});

describe.each(['exec1', 'boss'])('check-in by %s needs a payment for this year', (who) => {
  it('allows a paid member, who has no approved photo', async () => {
    await seed([`memberships/${year}_alice`, payment('alice', year, { voidedAt: null, voidedBy: null })]);
    await assertSucceeds(checkIn(who, 'alice', 'Alice Wu'));
  });

  it('allows an old payment with no undo fields', async () => {
    await seed([`memberships/${year}_alice`, payment('alice', year)]);
    await assertSucceeds(checkIn(who, 'alice', 'Alice Wu'));
  });

  it('refuses someone who has not paid, even when someone else has', async () => {
    await seed([`memberships/${year}_bob`, payment('bob', year)]);
    await assertFails(checkIn(who, 'alice', 'Alice Wu'));
  });

  it.each<[string, Record<string, unknown>]>([
    ['undone', UNDONE],
    ['marked undone by time only', { voidedAt: Timestamp.now() }],
    ['marked undone by exec only', { voidedBy: 'exec1' }],
  ])('refuses a payment that was %s', async (_what, undone) => {
    await seed([`memberships/${year}_alice`, payment('alice', year, undone)]);
    await assertFails(checkIn(who, 'alice', 'Alice Wu'));
  });

  it.each([-1, 1])('refuses a payment %d year from this one', async (by) => {
    const other = shiftYear(year, by);
    await seed([`memberships/${other}_alice`, payment('alice', other)]);
    await assertFails(checkIn(who, 'alice', 'Alice Wu'));
  });

  it('refuses a uid with no profile, paid or not', async () => {
    await assertFails(checkIn(who, 'ghost', 'Ghost'));
    await seed([`memberships/${year}_ghost`, payment('ghost', year)]);
    await assertFails(checkIn(who, 'ghost', 'Ghost'));
  });

  it.each(['Someone Else', 'alice wu', 'Alice Wu ', 'Bob'])('refuses the name "%s" on a paid member', async (name) => {
    await seed([`memberships/${year}_alice`, payment('alice', year)]);
    await assertFails(checkIn(who, 'alice', name));
  });
});

describe('check-in payment rule, other people', () => {
  it('a paid member cannot check themselves or anyone else in', async () => {
    await seed([`memberships/${year}_alice`, payment('alice', year)], [`memberships/${year}_bob`, payment('bob', year)]);
    await assertFails(checkIn('alice', 'alice', 'Alice Wu'));
    await assertFails(checkIn('alice', 'bob', 'Bob'));
  });

  it('a paid exec can check themselves in', async () => {
    await seed([`memberships/${year}_exec1`, payment('exec1', year)]);
    await assertSucceeds(checkIn('exec1', 'exec1', 'exec1'));
  });
});

describe('the app against the rule', () => {
  const paid = () => seed([`memberships/${year}_alice`, payment('alice', year, { voidedAt: null, voidedBy: null })]);
  /** Like the door screen: one more try when the rules refuse the write. */
  const scan = () =>
    checkInAtDoor('e1', 'alice', 'exec1').catch((e) => {
      if (e?.code !== 'permission-denied') throw e;
      return checkInAtDoor('e1', 'alice', 'exec1');
    });
  const stored = async () => {
    let data: any;
    await env.withSecurityRulesDisabled(async (ctx) => {
      data = (await getDoc(doc(ctx.firestore(), 'events/e1/checkins/alice'))).data();
    });
    return data;
  };

  it('a payment undone between the read and the write ends as not-member', async () => {
    await paid();
    mockBeforeCommit = () => seed([`memberships/${year}_alice`, payment('alice', year, UNDONE)]);
    expect((await scan()).outcome).toBe('not-member');
    expect(await stored()).toBeUndefined();
  });

  it('a name changed between the read and the write saves the new name', async () => {
    await paid();
    mockBeforeCommit = () => seed(['users/alice', memberUser('alice', { name: 'Alice Chen' })]);
    expect((await scan()).outcome).toBe('member-no-photo');
    expect((await stored()).name).toBe('Alice Chen');
  });

  it.each(['payment is undone', 'profile is deleted'])('a check-in can still be undone after the %s', async (what) => {
    await paid();
    await checkInAtDoor('e1', 'alice', 'exec1');
    if (what === 'payment is undone') await seed([`memberships/${year}_alice`, payment('alice', year, UNDONE)]);
    else await env.withSecurityRulesDisabled((ctx) => deleteDoc(doc(ctx.firestore(), 'users/alice')));
    await undoCheckIn('e1', await stored(), 'exec1');
    expect(await stored()).toBeUndefined();
  });
});

/**
 * The emulator's clock can't be set. So these load the real rules into a second demo project with one thing
 * changed: the check-in's membershipYearAt(request.time) gets a chosen moment instead. The rules engine runs the
 * same year function; only where "now" comes from differs.
 */
describe('deleting an event that another exec is still using', () => {
  it('leaves behind neither a check-in nor an undone one saved during the delete', async () => {
    const scannedAt = Timestamp.fromMillis(1_792_000_000_123);
    await seed(
      [`memberships/${year}_bob`, payment('bob', year)],
      ['events/e1/checkins/alice', { uid: 'alice', name: 'Alice Wu', scannedAt, scannedBy: 'exec1' }],
    );
    const [boss, exec] = [as('boss'), as('exec1')];
    (global as any).__execDb = boss;
    mockBeforeCommit = async () => {
      (global as any).__execDb = exec;
      await undoCheckIn('e1', { uid: 'alice', scannedAt }, 'exec1');
      expect((await checkInAtDoor('e1', 'bob', 'exec1')).outcome).toBe('member-no-photo');
      (global as any).__execDb = boss;
    };
    await deleteEvent('e1');
    await env.withSecurityRulesDisabled(async (ctx) => {
      expect((await getDoc(doc(ctx.firestore(), 'events/e1'))).exists()).toBe(false);
      for (const name of ['checkins', 'undoneCheckins']) {
        expect((await getDocs(collection(ctx.firestore(), 'events/e1', name))).docs.map((d) => d.id)).toEqual([]);
      }
    });
  });
});

describe('the membership year in the rules, at chosen moments', () => {
  const CALL = 'membershipYearAt(request.time)';
  const real = readFileSync(resolve(__dirname, '../../firestore.rules'), 'utf8');

  async function at(ms: number, paidYear: string) {
    const parts = real.split(CALL);
    expect(parts.length).toBe(3); // recording a payment, and checking in
    const clock = await initializeTestEnvironment({
      projectId: 'demo-acac-clock',
      firestore: { rules: parts.join(`membershipYearAt(timestamp.value(${ms}))`), host: '127.0.0.1', port: 8080 },
    });
    try {
      await clock.clearFirestore();
      await seedIn(clock, [...PEOPLE, [`memberships/${paidYear}_alice`, payment('alice', paidYear)]]);
      await checkIn('exec1', 'alice', 'Alice Wu', clock);
    } finally {
      await clock.cleanup();
    }
  }

  it.each([
    ['the last moment of August 31, Toronto', '2027-09-01T03:59:59.999Z', '2026-27'],
    ['the first moment of September 1, Toronto', '2027-09-01T04:00:00.000Z', '2027-28'],
    ['New Year, already January in UTC', '2027-01-01T04:30:00.000Z', '2026-27'],
    ['January 1, Toronto', '2027-01-01T05:00:00.000Z', '2026-27'],
    ['a winter evening', '2027-02-15T23:00:00.000Z', '2026-27'],
    ['a year ending in 00', '2099-10-01T12:00:00.000Z', '2099-00'],
    ['years with a leading zero', '2008-10-01T12:00:00.000Z', '2008-09'],
  ])('at %s (%s) counts only the payment for %s', async (_what, iso, expected) => {
    const moment = new Date(iso);
    // The app's own answer, so the two can't drift apart.
    expect(membershipYear(moment)).toBe(expected);
    await assertSucceeds(at(moment.getTime(), expected));
    await assertFails(at(moment.getTime(), shiftYear(expected, -1)));
    await assertFails(at(moment.getTime(), shiftYear(expected, 1)));
  }, 30_000);

  it('leaves the real rules in place', async () => {
    const other = shiftYear(year, -1);
    await seed([`memberships/${other}_alice`, payment('alice', other)]);
    await assertFails(checkIn('exec1', 'alice', 'Alice Wu'));
    await seed([`memberships/${year}_alice`, payment('alice', year)]);
    await assertSucceeds(checkIn('exec1', 'alice', 'Alice Wu'));
  });
});
