import { assertFails, assertSucceeds, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';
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
import { approvePhoto, getMembership, markPaid, searchMembers, setRole } from '../../src/data/memberships';
import { importMembers, linkImport, searchImports } from '../../src/data/imports';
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
    expect(await importMembers([{ name: 'Zed', email: 'zed@x.ca' }], year)).toEqual({ added: 1, skipped: 0 });
    expect(await importMembers([{ name: 'Zed', email: 'zed@x.ca' }, { name: 'Zoe', email: 'zoe@x.ca' }], year)).toEqual({ added: 1, skipped: 1 });
    expect((await searchImports('z')).map((r) => r.email)).toEqual(['zed@x.ca', 'zoe@x.ca']);
  });
  it('linkImport creates the imported membership and claims the entry, once', async () => {
    await importMembers([{ name: 'Alan', email: 'alan@x.ca' }], year);
    await assertSucceeds(linkImport('Alan@x.ca', 'alice', 'exec1'));
    await env.withSecurityRulesDisabled(async (ctx) => {
      const m = (await getDoc(doc(ctx.firestore(), `memberships/${year}_alice`))).data()!;
      expect(m).toMatchObject({ uid: 'alice', year, method: 'imported', markedBy: 'exec1' });
      expect((await getDoc(doc(ctx.firestore(), 'importedMembers/alan@x.ca'))).data()!.claimedBy).toBe('alice');
    });
    await expect(linkImport('alan@x.ca', 'bob', 'exec1')).rejects.toThrow('Already linked');
    expect(await searchImports('alan')).toEqual([]);
  });
  it('linkImport refuses a member who already paid', async () => {
    await importMembers([{ name: 'Al', email: 'al@x.ca' }], year);
    await markPaid('alice', 'cash', 'exec1', 'photos/alice/1.jpg');
    await expect(linkImport('al@x.ca', 'alice', 'exec1')).rejects.toThrow('Already paid for this year');
  });
});
