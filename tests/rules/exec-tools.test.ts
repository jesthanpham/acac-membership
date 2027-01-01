import { assertFails, assertSucceeds, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, Timestamp, updateDoc, where } from 'firebase/firestore';
import { makeEnv, memberUser } from './helpers';

// The data functions import `db` from src/firebase, which would connect to the emulator as an
// unauthenticated client. Swap it for an authenticated exec context so the REAL functions run
// against the REAL rules.
jest.mock('../../src/firebase', () => ({
  get db() {
    return (global as any).__execDb;
  },
  functions: {},
}));
import { approvePhoto, getMembership, listPayments, markPaid, NAME_CHANGED, setRole, voidMembership } from '../../src/data/memberships';
import { importMemberList, linkImport, searchImports } from '../../src/data/imports';
import { isPaid } from '../../src/domain/cardStatus';
import { membershipYear, shiftYear } from '../../src/domain/membershipYear';
import { setServerOffset } from '../../src/domain/serverClock';

let env: RulesTestEnvironment;
const year = membershipYear(new Date());
setServerOffset(0); // the server runs on this machine

const signIn = (uid: string) => ((global as any).__execDb = env.authenticatedContext(uid, { email: `${uid}@example.com` }).firestore());
/** Importing is an owner's job; the rest of the file runs as an exec. */
const asOwner = async <T>(job: () => Promise<T>): Promise<T> => {
  signIn('owner1');
  try {
    return await job();
  } finally {
    signIn('exec1');
  }
};
const runImport = async (rows: { name: string; email: string }[], forYear = year) => {
  const { imported, renewed, skipped, failed } = await importMemberList(rows, { execUid: 'owner1', execName: 'owner1', year: forYear });
  expect(failed).toEqual([]);
  return { imported, renewed, skipped };
};
const importList = (...args: Parameters<typeof runImport>) => asOwner(() => runImport(...args));
const ALAN = { idCheckedName: 'Alan' };
/** Read and write as the server would, past the rules. */
const stored = async (path: string) => {
  let data: any;
  await env.withSecurityRulesDisabled(async (ctx) => {
    data = (await getDoc(doc(ctx.firestore(), path))).data();
  });
  return data;
};
const seedDoc = (path: string, data: object) =>
  env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), path), data);
  });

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
    await setDoc(doc(db, 'users/alice'), memberUser('alice', { name: 'Alice Wu', searchName: 'alice wu', pendingPhotoPath: 'photos/alice/1.jpg' }));
    await setDoc(doc(db, 'users/bob'), memberUser('bob', { name: 'Bob', searchName: 'bob', pendingPhotoPath: 'photos/mallory/1.jpg' }));
    await setDoc(doc(db, 'users/carol'), memberUser('carol', { name: 'Carol', searchName: 'carol', email: 'alan@example.com' }));
  });
  signIn('exec1');
});

describe('exec tools against the rules', () => {
  it('markPaid writes the membership and moves the pending photo', async () => {
    await assertSucceeds(markPaid('alice', 'cash', 'exec1', 'photos/alice/1.jpg'));
    await env.withSecurityRulesDisabled(async (ctx) => {
      const m = (await getDoc(doc(ctx.firestore(), `memberships/${year}_alice`))).data()!;
      expect(m).toMatchObject({ uid: 'alice', year, method: 'cash', markedBy: 'exec1' });
      const u = (await getDoc(doc(ctx.firestore(), 'users/alice'))).data()!;
      expect(u.photoPath).toBe('photos/alice/1.jpg');
      expect(u.pendingPhotoPath).toBeNull();
    });
  });
  it('markPaid leaves a foreign pending path but still records payment', async () => {
    await assertSucceeds(markPaid('bob', 'etransfer', 'exec1', 'photos/mallory/1.jpg'));
    await env.withSecurityRulesDisabled(async (ctx) => {
      expect((await getDoc(doc(ctx.firestore(), `memberships/${year}_bob`))).exists()).toBe(true);
      const u = (await getDoc(doc(ctx.firestore(), 'users/bob'))).data()!;
      expect(u.pendingPhotoPath).toBe('photos/mallory/1.jpg');
      expect(u.photoPath).toBeNull();
    });
  });
  it('getMembership via getDoc works for execs, nonexistent or not', async () => {
    expect(await getMembership('alice', year)).toBeNull();
    await markPaid('alice', 'cash', 'exec1', 'photos/alice/1.jpg');
    expect((await getMembership('alice', year))?.method).toBe('cash');
  });
  it('approvePhoto approves a valid path and rejects a foreign one', async () => {
    await assertSucceeds(approvePhoto('alice', 'photos/alice/1.jpg'));
    await expect(approvePhoto('bob', 'photos/mallory/1.jpg')).rejects.toThrow('Photo path does not belong to this member');
  });
  describe('a photo submitted after the exec looked is never approved unseen', () => {
    const swapPending = () =>
      env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users/alice'), { pendingPhotoPath: 'photos/alice/2-friend.jpg' }, { merge: true });
      });
    const readAlice = async () => {
      let out: object = {};
      await env.withSecurityRulesDisabled(async (ctx) => {
        const u = (await getDoc(doc(ctx.firestore(), 'users/alice'))).data()!;
        const m = await getDoc(doc(ctx.firestore(), `memberships/${year}_alice`));
        out = { photoPath: u.photoPath, pendingPhotoPath: u.pendingPhotoPath, paid: m.exists() };
      });
      return out;
    };
    it('approvePhoto rejects and writes nothing', async () => {
      const seen = (await getDoc(doc((global as any).__execDb, 'users/alice'))).data()!.pendingPhotoPath;
      await swapPending();
      await expect(approvePhoto('alice', seen)).rejects.toThrow('Photo changed, check again');
      expect(await readAlice()).toEqual({ photoPath: null, pendingPhotoPath: 'photos/alice/2-friend.jpg', paid: false });
    });
    it('markPaid rejects, records no payment and approves nothing', async () => {
      const seen = (await getDoc(doc((global as any).__execDb, 'users/alice'))).data()!.pendingPhotoPath;
      await swapPending();
      await expect(markPaid('alice', 'cash', 'exec1', seen)).rejects.toThrow('Photo changed, check again');
      expect(await readAlice()).toEqual({ photoPath: null, pendingPhotoPath: 'photos/alice/2-friend.jpg', paid: false });
    });
    it('markPaid with no photo seen rejects if one arrived since', async () => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users/carol'), { pendingPhotoPath: 'photos/carol/1.jpg' }, { merge: true });
      });
      await expect(markPaid('carol', 'cash', 'exec1', null)).rejects.toThrow('Photo changed, check again');
    });
  });
  it('a payment can be undone and taken again', async () => {
    await markPaid('alice', 'cash', 'exec1', 'photos/alice/1.jpg', 'exec1');
    await expect(markPaid('alice', 'cash', 'exec1', null)).rejects.toThrow('Already paid for this year');
    await assertSucceeds(voidMembership('alice', year, 'exec1'));
    const undone = (await getMembership('alice', year))!;
    expect(isPaid(undone)).toBe(false);
    expect(undone).toMatchObject({ method: 'cash', markedByName: 'exec1', voidedBy: 'exec1' });
    await assertSucceeds(markPaid('alice', 'etransfer', 'exec1', null, 'exec1'));
    expect(await getMembership('alice', year)).toMatchObject({ method: 'etransfer', voidedAt: null, voidedBy: null });
    await assertSucceeds(voidMembership('alice', year, 'exec1'));
    await assertSucceeds(markPaid('alice', 'cash', 'exec1', null, 'exec1'));
    // Everything that was undone is still in the export.
    expect((await listPayments(year)).rows.map((r) => [r.method, !!r.voided]).sort()).toEqual([['cash', false], ['cash', true], ['etransfer', true]]);
  });
  describe('member numbers', () => {
    const numbers = async (...uids: string[]) => Promise.all(uids.map(async (u) => (await stored(`users/${u}`)).memberNo));
    it('the first payment gives the next number; paying again after an undo keeps it', async () => {
      await markPaid('alice', 'cash', 'exec1', 'photos/alice/1.jpg');
      expect(await stored('counters/members')).toEqual({ next: 2, lastUid: 'alice' });
      await voidMembership('alice', year, 'exec1');
      expect(await numbers('alice')).toEqual([1]);
      await markPaid('alice', 'etransfer', 'exec1', null);
      await markPaid('carol', 'cash', 'exec1', null);
      expect(await numbers('alice', 'carol')).toEqual([1, 2]);
      expect(await stored('counters/members')).toEqual({ next: 3, lastUid: 'carol' });
      expect((await listPayments(year)).rows.map((r) => r.memberNo).sort()).toEqual([1, 1, 2]);
    });
    it('people marked paid at the same moment all get one, each a different one', async () => {
      const uids = ['p1', 'p2', 'p3', 'p4'];
      for (const u of uids) await seedDoc(`users/${u}`, memberUser(u));
      await Promise.all(uids.map((u) => markPaid(u, 'cash', 'exec1', null)));
      expect((await numbers(...uids)).sort()).toEqual([1, 2, 3, 4]);
      expect((await stored('counters/members')).next).toBe(5);
    }, 60_000);
    it('matching to the paid list gives one', async () => {
      await seedDoc('counters/members', { next: 142, lastUid: 'x' });
      await importList([{ name: 'Alan', email: 'alan@x.ca' }]);
      await assertSucceeds(linkImport('alan@x.ca', 'alice', 'exec1', null, ALAN));
      expect(await numbers('alice')).toEqual([142]);
      expect(await stored('counters/members')).toEqual({ next: 143, lastUid: 'alice' });
    });
    it('an exec who records their own payment gets one', async () => {
      await assertSucceeds(markPaid('exec1', 'cash', 'exec1', null));
      expect(await numbers('exec1')).toEqual([1]);
    });
  });
  it('setRole works for an owner and is refused for an exec', async () => {
    await assertFails(setRole('alice', 'exec'));
    await seedDoc('users/boss', memberUser('boss', { role: 'owner' }));
    (global as any).__execDb = env.authenticatedContext('boss', { email: 'boss@example.com' }).firestore();
    await assertSucceeds(setRole('alice', 'exec'));
    await assertSucceeds(setRole('alice', 'member'));
  });
  it('a payment can leave the waiting photo waiting', async () => {
    await assertSucceeds(markPaid('alice', 'cash', 'exec1', 'photos/alice/1.jpg', 'exec1', { approvePhoto: false }));
    expect(isPaid(await getMembership('alice', year))).toBe(true);
    expect(await stored('users/alice')).toMatchObject({ photoPath: null, pendingPhotoPath: 'photos/alice/1.jpg' });
    await assertSucceeds(approvePhoto('alice', 'photos/alice/1.jpg', 'Alice Wu'));
  });
  it('a member who renamed themselves since the exec looked is neither paid nor approved', async () => {
    const alice = env.authenticatedContext('alice', { email: 'alice@example.com' }).firestore();
    await assertSucceeds(updateDoc(doc(alice, 'users/alice'), { name: 'Bob', searchName: 'bob' }));
    await expect(markPaid('alice', 'cash', 'exec1', 'photos/alice/1.jpg', null, { expectedName: 'Alice Wu' })).rejects.toThrow(NAME_CHANGED);
    await expect(approvePhoto('alice', 'photos/alice/1.jpg', 'Alice Wu')).rejects.toThrow(NAME_CHANGED);
    expect(await getMembership('alice', year)).toBeNull();
    expect(await stored('users/alice')).toMatchObject({ photoPath: null });
  });
});

describe('import tools against the rules', () => {
  it('importMemberList writes new entries and skips existing ones', async () => {
    expect(await importList([{ name: 'Zed', email: 'zed@x.ca' }])).toEqual({ imported: 1, renewed: 0, skipped: 0 });
    expect(await importList([{ name: 'Zed', email: 'zed@x.ca' }, { name: 'Zoe', email: 'zoe@x.ca' }])).toEqual({ imported: 1, renewed: 0, skipped: 1 });
    expect((await searchImports('z')).map((r) => r.email)).toEqual(['zed@x.ca', 'zoe@x.ca']);
  });
  describe('a returning member', () => {
    const old = { name: 'Alan Old', email: 'alan@x.ca', year: '2000-01', claimedBy: 'alice' };
    const rows = [{ name: 'Alan', email: 'alan@x.ca' }];

    it('is renewed, can be linked again, and keeps the old year on record', async () => {
      const oldMembership = { uid: 'alice', year: '2000-01', method: 'imported', markedBy: null };
      await seedDoc('importedMembers/alan@x.ca', old);
      await seedDoc('memberships/2000-01_alice', oldMembership);
      expect(await importList(rows)).toEqual({ imported: 0, renewed: 1, skipped: 0 });
      const previousYears = { '2000-01': { name: 'Alan Old', claimedBy: 'alice' } };
      expect(await stored('importedMembers/alan@x.ca')).toEqual({ name: 'Alan', email: 'alan@x.ca', year, claimedBy: null, importedBy: 'owner1', previousYears });
      await linkImport('alan@x.ca', 'alice', 'exec1', null, ALAN);
      expect(await stored('importedMembers/alan@x.ca')).toMatchObject({ claimedBy: 'alice', previousYears });
      expect(await stored(`memberships/${year}_alice`)).toMatchObject({ method: 'imported' });
      expect(await stored('memberships/2000-01_alice')).toEqual(oldMembership);
      // A second import of the same list changes nothing.
      expect(await importList(rows)).toEqual({ imported: 0, renewed: 0, skipped: 1 });
      expect(await stored('importedMembers/alan@x.ca')).toMatchObject({ claimedBy: 'alice', previousYears });
    });
    it('matched by hand last year is activated again by the new list', async () => {
      await seedDoc('importedMembers/alan@x.ca', { ...old, year: shiftYear(year, -1) });
      expect(await importList(rows)).toEqual({ imported: 0, renewed: 1, skipped: 0 });
      expect(await stored('importedMembers/alan@x.ca')).toMatchObject({ year, claimedBy: 'alice' });
      expect(await stored(`memberships/${year}_alice`)).toMatchObject({ method: 'imported', markedBy: 'owner1', voidedAt: null, carriedOver: true });
      expect(await stored('users/alice')).toMatchObject({ memberNo: 1 });
    });
    it('leaves entries of the same or a newer year alone', async () => {
      await seedDoc('importedMembers/alan@x.ca', { ...old, year: '2099-00' });
      await seedDoc('importedMembers/amy@x.ca', { ...old, email: 'amy@x.ca', year });
      expect(await importList([...rows, { name: 'Amy', email: 'amy@x.ca' }])).toEqual({ imported: 0, renewed: 0, skipped: 2 });
      expect(await stored('importedMembers/alan@x.ca')).toEqual({ ...old, year: '2099-00' });
      expect(await stored('importedMembers/amy@x.ca')).toEqual({ ...old, email: 'amy@x.ca', year });
    });
    it('imports a list larger than one transaction', async () => {
      await seedDoc('importedMembers/alan@x.ca', old);
      const many = Array.from({ length: 250 }, (_, i) => ({ name: `N${i}`, email: `n${i}@x.ca` }));
      expect(await importList([...many, ...rows])).toEqual({ imported: 250, renewed: 1, skipped: 0 });
      expect(await stored('importedMembers/n249@x.ca')).toEqual({ name: 'N249', email: 'n249@x.ca', year, claimedBy: null, importedBy: 'owner1' });
    }, 30000);
    it('two owners importing at once renew once and lose no history', async () => {
      await seedDoc('importedMembers/alan@x.ca', old);
      const res = await asOwner(() => Promise.all([runImport(rows), runImport(rows)]));
      expect(res.map((r) => r.renewed).sort()).toEqual([0, 1]);
      expect((await stored('importedMembers/alan@x.ca')).previousYears).toEqual({ '2000-01': { name: 'Alan Old', claimedBy: 'alice' } });
    });
  });
  it('a wrong match can be undone, and the entry matched to the right person', async () => {
    await importList([{ name: 'Alan', email: 'alan@x.ca' }]);
    await linkImport('alan@x.ca', 'bob', 'exec1', null, ALAN);
    await expect(linkImport('alan@x.ca', 'alice', 'exec1', null, ALAN)).rejects.toThrow('Already linked');
    await assertSucceeds(voidMembership('bob', year, 'exec1'));
    expect((await searchImports('alan')).map((r) => r.email)).toEqual(['alan@x.ca']);
    await assertSucceeds(linkImport('alan@x.ca', 'alice', 'exec1', null, ALAN));
    expect(isPaid(await getMembership('alice', year))).toBe(true);
    expect(isPaid(await getMembership('bob', year))).toBe(false);
    expect(await stored('importedMembers/alan@x.ca')).toMatchObject({ claimedBy: 'alice', importedBy: 'exec1' });
  });
  it("next year's list leaves the people who have not signed up yet on this year's", async () => {
    const next = shiftYear(year, 1);
    const alan = { name: 'Alan', email: 'alan@x.ca' };
    const carol = { name: 'Carol', email: 'alan@example.com' }; // the email on Carol's account
    await importList([alan]);
    await seedDoc(`importedMembers/${carol.email}`, { ...carol, year, claimedBy: 'carol', importedBy: 'exec1' });
    const report = await asOwner(() => importMemberList([alan, carol, { name: 'Zed', email: 'zed@x.ca' }], { execUid: 'owner1', year: next }));
    expect(report).toMatchObject({ imported: 1, renewed: 1, failed: [], kept: [{ ...alan, why: 'not-signed-up' }] });
    expect(await stored('importedMembers/alan@x.ca')).toMatchObject({ year, claimedBy: null });
    expect(await stored(`importedMembers/${carol.email}`)).toMatchObject({ year: next, claimedBy: null });
    // Alan can still be matched for this year.
    await assertSucceeds(linkImport('alan@x.ca', 'alice', 'exec1', null, ALAN));
  });
  it('linkImport creates the imported membership and claims the entry, once', async () => {
    await importList([{ name: 'Alan', email: 'alan@x.ca' }]);
    await assertSucceeds(linkImport('Alan@x.ca', 'alice', 'exec1', null, ALAN));
    await env.withSecurityRulesDisabled(async (ctx) => {
      const m = (await getDoc(doc(ctx.firestore(), `memberships/${year}_alice`))).data()!;
      expect(m).toMatchObject({ uid: 'alice', year, method: 'imported', markedBy: 'exec1' });
      expect((await getDoc(doc(ctx.firestore(), 'importedMembers/alan@x.ca'))).data()!.claimedBy).toBe('alice');
    });
    await expect(linkImport('alan@x.ca', 'bob', 'exec1', null, ALAN)).rejects.toThrow('Already linked');
    expect(await searchImports('alan')).toEqual([]);
  });
  it('an undone list payment can be put back with linkImport', async () => {
    await importList([{ name: 'Alan', email: 'alan@x.ca' }]);
    await linkImport('alan@x.ca', 'alice', 'exec1', null, ALAN);
    await voidMembership('alice', year, 'exec1');
    await assertSucceeds(linkImport('alan@x.ca', 'alice', 'exec1', null, ALAN));
    expect(isPaid((await getMembership('alice', year))!)).toBe(true);
  });
  it('undo then match again keeps the ID check of both payments', async () => {
    await importList([{ name: 'Alan', email: 'alan@x.ca' }]);
    await linkImport('alan@x.ca', 'alice', 'exec1', null, ALAN);
    expect(await stored(`memberships/${year}_alice`)).toMatchObject({ idChecked: true });
    await assertSucceeds(voidMembership('alice', year, 'exec1'));
    await assertSucceeds(linkImport('alan@x.ca', 'alice', 'exec1', null, ALAN));
    await assertSucceeds(voidMembership('alice', year, 'exec1'));
    await assertSucceeds(markPaid('alice', 'cash', 'exec1', 'photos/alice/1.jpg'));
    const m = await stored(`memberships/${year}_alice`);
    expect(m).not.toHaveProperty('idChecked');
    expect(m.previous.map((p: any) => [p.method, p.idChecked, p.carriedOver])).toEqual([['imported', true, null], ['imported', true, null]]);
    expect((await listPayments(year)).rows.filter((r) => r.voided)).toHaveLength(2);
  });
  it('an older payment, saved without the new fields, can be undone and replaced', async () => {
    const at = Timestamp.fromDate(new Date('2026-10-05T18:30:00Z'));
    const older = { method: 'cash', markedBy: 'exec1', markedByName: null, paidAt: at, voidedAt: at, voidedBy: 'exec1' };
    await seedDoc(`memberships/${year}_alice`, { uid: 'alice', year, ...older, method: 'imported', voidedAt: null, voidedBy: null, previous: [older] });
    await importList([{ name: 'Alan', email: 'alan@x.ca' }]);
    await assertSucceeds(voidMembership('alice', year, 'exec1'));
    await assertSucceeds(linkImport('alan@x.ca', 'alice', 'exec1', null, ALAN));
    const m = await stored(`memberships/${year}_alice`);
    expect(m.idChecked).toBe(true);
    expect(m.previous[0]).toEqual(older); // as it was
    expect(m.previous[1]).toMatchObject({ method: 'imported', idChecked: null, carriedOver: null });
  });
  it('an exec cannot import', async () => {
    const report = await importMemberList([{ name: 'Zed', email: 'zed@x.ca' }], { execUid: 'exec1', year });
    expect(report).toMatchObject({ imported: 0, chunks: [{ reason: 'You do not have permission to import.' }] });
  });
  it('linkImport refuses a member who already paid', async () => {
    await importList([{ name: 'Al', email: 'al@x.ca' }]);
    await markPaid('alice', 'cash', 'exec1', 'photos/alice/1.jpg');
    await expect(linkImport('al@x.ca', 'alice', 'exec1', null, { idCheckedName: 'Al' })).rejects.toThrow('Already paid for this year');
  });

  describe('listPayments (treasurer export)', () => {
    const paid = (uid: string, over: Record<string, unknown> = {}) => ({
      uid, year, method: 'cash', markedBy: 'exec1', paidAt: Timestamp.fromDate(new Date('2026-10-05T18:30:00Z')), ...over,
    });
    beforeEach(async () => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        await setDoc(doc(db, `memberships/${year}_alice`), paid('alice'));
        await setDoc(doc(db, `memberships/${year}_carol`), paid('carol', { method: 'imported', markedBy: null }));
        await setDoc(doc(db, `memberships/${year}_ghost`), paid('ghost', { method: 'imported', markedBy: null }));
        await setDoc(doc(db, 'memberships/2000-01_bob'), paid('bob', { year: '2000-01' }));
      });
    });
    it('an exec lists one year, joined to user docs; a member with no user doc stays in with a note', async () => {
      const { rows, truncated } = await listPayments(year);
      expect(truncated).toBe(false);
      expect(rows.map((r) => [r.name, r.method, r.recordedBy, r.note])).toEqual(
        expect.arrayContaining([
          ['Alice Wu', 'cash', 'exec1', ''],
          ['Carol', 'imported', null, ''],
          ['(no user record)', 'imported', null, 'No user record for member ghost'],
        ]),
      );
      expect(rows).toHaveLength(3); // the 2000-01 payment is another year
      expect(rows.find((r) => r.name === 'Alice Wu')!.paidAt).toEqual(new Date('2026-10-05T18:30:00Z'));
    });
    it('a regular member cannot list the payments, by year or any other way', async () => {
      const alice = env.authenticatedContext('alice', { email: 'alice@example.com' }).firestore();
      await assertFails(getDocs(query(collection(alice, 'memberships'), where('year', '==', year))));
      await assertFails(getDocs(collection(alice, 'memberships')));
      await assertSucceeds(getDocs(query(collection(alice, 'memberships'), where('uid', '==', 'alice'))));
    });
  });
});
