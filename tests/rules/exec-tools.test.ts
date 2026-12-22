import { assertFails, assertSucceeds, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, Timestamp, updateDoc, where } from 'firebase/firestore';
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
import { approvePhoto, getMembership, listPayments, markPaid, searchMembers, setRole, voidMembership } from '../../src/data/memberships';
import { importMembers, linkImport, searchImports } from '../../src/data/imports';
import { isPaid } from '../../src/domain/cardStatus';
import { membershipYear, shiftYear } from '../../src/domain/membershipYear';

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
    await setDoc(doc(db, 'users/alice'), memberUser('alice', { name: 'Alice Wu', searchName: 'alice wu', pendingPhotoPath: 'photos/alice/1.jpg' }));
    await setDoc(doc(db, 'users/bob'), memberUser('bob', { name: 'Bob', searchName: 'bob', pendingPhotoPath: 'photos/mallory/1.jpg' }));
    await setDoc(doc(db, 'users/carol'), memberUser('carol', { name: 'Carol', searchName: 'carol', email: 'alan@example.com' }));
  });
  (global as any).__execDb = env.authenticatedContext('exec1', { email: 'exec1@example.com' }).firestore();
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
    await markPaid('alice', 'cash', 'exec1', 'photos/alice/1.jpg', 'Xia');
    await expect(markPaid('alice', 'cash', 'exec1', null)).rejects.toThrow('Already paid for this year');
    await assertSucceeds(voidMembership('alice', year, 'exec1'));
    const undone = (await getMembership('alice', year))!;
    expect(isPaid(undone)).toBe(false);
    expect(undone).toMatchObject({ method: 'cash', markedByName: 'Xia', voidedBy: 'exec1' });
    await assertSucceeds(markPaid('alice', 'etransfer', 'exec1', null, 'Xia'));
    expect(await getMembership('alice', year)).toMatchObject({ method: 'etransfer', voidedAt: null, voidedBy: null });
  });
  it('setRole promotes another user', async () => {
    await assertSucceeds(setRole('alice', 'exec'));
    await assertFails(setRole('exec1', 'member'));
  });
  it('searchMembers matches name or email prefix', async () => {
    expect((await searchMembers('al')).map((u) => u.uid)).toEqual(['alice', 'carol']);
    expect((await searchMembers('bob@')).map((u) => u.uid)).toEqual(['bob']);
  });
});

describe('import tools against the rules', () => {
  it('importMembers writes new entries and skips existing ones', async () => {
    expect(await importMembers([{ name: 'Zed', email: 'zed@x.ca' }], year, 'exec1')).toEqual({ added: 1, renewed: 0, skipped: 0 });
    expect(await importMembers([{ name: 'Zed', email: 'zed@x.ca' }, { name: 'Zoe', email: 'zoe@x.ca' }], year, 'exec1')).toEqual({ added: 1, renewed: 0, skipped: 1 });
    expect((await searchImports('z')).map((r) => r.email)).toEqual(['zed@x.ca', 'zoe@x.ca']);
  });
  describe('a returning member', () => {
    const old = { name: 'Alan Old', email: 'alan@x.ca', year: '2000-01', claimedBy: 'alice' };
    const seed = (path: string, data: object) =>
      env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), path), data);
      });
    const read = async (path: string) => {
      let data: any;
      await env.withSecurityRulesDisabled(async (ctx) => {
        data = (await getDoc(doc(ctx.firestore(), path))).data();
      });
      return data;
    };
    const rows = [{ name: 'Alan', email: 'alan@x.ca' }];

    it('is renewed, can be linked again, and keeps the old year on record', async () => {
      const oldMembership = { uid: 'alice', year: '2000-01', method: 'imported', markedBy: null };
      await seed('importedMembers/alan@x.ca', old);
      await seed('memberships/2000-01_alice', oldMembership);
      expect(await importMembers(rows, year, 'exec1')).toEqual({ added: 0, renewed: 1, skipped: 0 });
      const previousYears = { '2000-01': { name: 'Alan Old', claimedBy: 'alice' } };
      expect(await read('importedMembers/alan@x.ca')).toEqual({ name: 'Alan', email: 'alan@x.ca', year, claimedBy: null, importedBy: 'exec1', previousYears });
      await linkImport('alan@x.ca', 'alice', 'exec1');
      expect(await read('importedMembers/alan@x.ca')).toMatchObject({ claimedBy: 'alice', previousYears });
      expect(await read(`memberships/${year}_alice`)).toMatchObject({ method: 'imported' });
      expect(await read('memberships/2000-01_alice')).toEqual(oldMembership);
      // A second import of the same list changes nothing.
      expect(await importMembers(rows, year, 'exec1')).toEqual({ added: 0, renewed: 0, skipped: 1 });
      expect(await read('importedMembers/alan@x.ca')).toMatchObject({ claimedBy: 'alice', previousYears });
    });
    it('matched by hand last year is activated again by the new list', async () => {
      await seed('importedMembers/alan@x.ca', { ...old, year: shiftYear(year, -1) });
      expect(await importMembers(rows, year, 'exec1')).toEqual({ added: 0, renewed: 1, skipped: 0 });
      expect(await read('importedMembers/alan@x.ca')).toMatchObject({ year, claimedBy: 'alice' });
      expect(await read(`memberships/${year}_alice`)).toMatchObject({ method: 'imported', markedBy: 'exec1', voidedAt: null });
    });
    it('leaves entries of the same or a newer year alone', async () => {
      await seed('importedMembers/alan@x.ca', { ...old, year: '2099-00' });
      await seed('importedMembers/amy@x.ca', { ...old, email: 'amy@x.ca', year });
      expect(await importMembers([...rows, { name: 'Amy', email: 'amy@x.ca' }], year, 'exec1')).toEqual({ added: 0, renewed: 0, skipped: 2 });
      expect(await read('importedMembers/alan@x.ca')).toEqual({ ...old, year: '2099-00' });
      expect(await read('importedMembers/amy@x.ca')).toEqual({ ...old, email: 'amy@x.ca', year });
    });
    it('imports a list larger than one transaction', async () => {
      await seed('importedMembers/alan@x.ca', old);
      const many = Array.from({ length: 250 }, (_, i) => ({ name: `N${i}`, email: `n${i}@x.ca` }));
      expect(await importMembers([...many, ...rows], year, 'exec1')).toEqual({ added: 250, renewed: 1, skipped: 0 });
      expect(await read('importedMembers/n249@x.ca')).toEqual({ name: 'N249', email: 'n249@x.ca', year, claimedBy: null, importedBy: 'exec1' });
    }, 30000);
    it('two execs importing at once renew once and lose no history', async () => {
      await seed('importedMembers/alan@x.ca', old);
      const res = await Promise.all([importMembers(rows, year, 'exec1'), importMembers(rows, year, 'exec1')]);
      expect(res.map((r) => r.renewed).sort()).toEqual([0, 1]);
      expect((await read('importedMembers/alan@x.ca')).previousYears).toEqual({ '2000-01': { name: 'Alan Old', claimedBy: 'alice' } });
    });
  });
  it('after a wrong link, the right person is blocked until claimedBy is reset (LAUNCH.md section 10)', async () => {
    await importMembers([{ name: 'Alan', email: 'alan@x.ca' }], year, 'exec1');
    await linkImport('alan@x.ca', 'bob', 'exec1');
    await env.withSecurityRulesDisabled(async (ctx) => {
      await deleteDoc(doc(ctx.firestore(), `memberships/${year}_bob`));
    });
    await expect(linkImport('alan@x.ca', 'alice', 'exec1')).rejects.toThrow('Already linked');
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'importedMembers/alan@x.ca'), { claimedBy: null });
    });
    await assertSucceeds(linkImport('alan@x.ca', 'alice', 'exec1'));
  });
  it('linkImport creates the imported membership and claims the entry, once', async () => {
    await importMembers([{ name: 'Alan', email: 'alan@x.ca' }], year, 'exec1');
    await assertSucceeds(linkImport('Alan@x.ca', 'alice', 'exec1'));
    await env.withSecurityRulesDisabled(async (ctx) => {
      const m = (await getDoc(doc(ctx.firestore(), `memberships/${year}_alice`))).data()!;
      expect(m).toMatchObject({ uid: 'alice', year, method: 'imported', markedBy: 'exec1' });
      expect((await getDoc(doc(ctx.firestore(), 'importedMembers/alan@x.ca'))).data()!.claimedBy).toBe('alice');
    });
    await expect(linkImport('alan@x.ca', 'bob', 'exec1')).rejects.toThrow('Already linked');
    expect(await searchImports('alan')).toEqual([]);
  });
  it('an undone list payment can be put back with linkImport', async () => {
    await importMembers([{ name: 'Alan', email: 'alan@x.ca' }], year, 'exec1');
    await linkImport('alan@x.ca', 'alice', 'exec1');
    await voidMembership('alice', year, 'exec1');
    await assertSucceeds(linkImport('alan@x.ca', 'alice', 'exec1'));
    expect(isPaid((await getMembership('alice', year))!)).toBe(true);
  });
  it('linkImport refuses a member who already paid', async () => {
    await importMembers([{ name: 'Al', email: 'al@x.ca' }], year, 'exec1');
    await markPaid('alice', 'cash', 'exec1', 'photos/alice/1.jpg');
    await expect(linkImport('al@x.ca', 'alice', 'exec1')).rejects.toThrow('Already paid for this year');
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
