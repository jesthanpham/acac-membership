import { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, setDoc, Timestamp } from 'firebase/firestore';
import { makeEnv, memberUser } from './helpers';

jest.mock('../../src/firebase', () => ({
  get db() {
    return (global as any).__execDb;
  },
  functions: {},
}));
import { addNonMember, checkIn, createEvent } from '../../src/data/events';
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
    await setDoc(doc(db, 'users/alice'), memberUser('alice', { name: 'Alice Wu' }));
    await setDoc(doc(db, 'users/bob'), memberUser('bob', { name: 'Bob' }));
    await setDoc(doc(db, 'users/carol'), memberUser('carol', { name: 'Carol' }));
    await setDoc(doc(db, `memberships/${year}_alice`), { uid: 'alice', year, method: 'cash', markedBy: 'exec1', paidAt: Timestamp.now() });
    await setDoc(doc(db, 'memberships/2019-20_carol'), { uid: 'carol', year: '2019-20', method: 'cash', markedBy: 'exec1', paidAt: Timestamp.now() });
  });
  (global as any).__execDb = env.authenticatedContext('exec1', { email: 'exec1@example.com' }).firestore();
});

const checkins = async (eventId: string) => {
  let n = -1;
  await env.withSecurityRulesDisabled(async (ctx) => {
    n = (await getDocs(collection(ctx.firestore(), `events/${eventId}/checkins`))).size;
  });
  return n;
};

describe('events data against the rules', () => {
  it('createEvent writes the event with a zero non-member count', async () => {
    const id = await createEvent('Welcome Night', '2026-09-10', 'exec1');
    await env.withSecurityRulesDisabled(async (ctx) => {
      expect((await getDoc(doc(ctx.firestore(), `events/${id}`))).data()).toEqual({
        name: 'Welcome Night', date: '2026-09-10', createdBy: 'exec1', nonMemberCount: 0,
      });
    });
  });

  it('checkIn of an active member writes the check-in', async () => {
    const id = await createEvent('E', '2026-09-10', 'exec1');
    const res = await checkIn(id, 'alice', 'exec1');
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
    const id = await createEvent('E', '2026-09-10', 'exec1');
    await checkIn(id, 'alice', 'exec1');
    const res = await checkIn(id, 'alice', 'exec1');
    expect(res.outcome).toBe('duplicate');
    expect(res.firstScannedAt).toBeInstanceOf(Date);
    expect(await checkins(id)).toBe(1);
  });

  it('two concurrent scans give exactly one check-in', async () => {
    const id = await createEvent('E', '2026-09-10', 'exec1');
    const [a, b] = await Promise.all([checkIn(id, 'alice', 'exec1'), checkIn(id, 'alice', 'exec1')]);
    expect([a.outcome, b.outcome].sort()).toEqual(['duplicate', 'member']);
    expect(await checkins(id)).toBe(1);
  });

  it('pending and expired members are not-member and nothing is written', async () => {
    const id = await createEvent('E', '2026-09-10', 'exec1');
    expect((await checkIn(id, 'bob', 'exec1')).outcome).toBe('not-member');
    expect((await checkIn(id, 'carol', 'exec1')).outcome).toBe('not-member');
    expect(await checkins(id)).toBe(0);
  });

  it('an unknown member throws', async () => {
    const id = await createEvent('E', '2026-09-10', 'exec1');
    await expect(checkIn(id, 'ghost', 'exec1')).rejects.toThrow('Unknown member');
  });

  it('addNonMember twice makes the count 2', async () => {
    const id = await createEvent('E', '2026-09-10', 'exec1');
    await addNonMember(id);
    await addNonMember(id);
    await env.withSecurityRulesDisabled(async (ctx) => {
      expect((await getDoc(doc(ctx.firestore(), `events/${id}`))).data()!.nonMemberCount).toBe(2);
    });
  });
});
