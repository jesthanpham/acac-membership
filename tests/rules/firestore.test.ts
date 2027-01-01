import { assertFails, assertSucceeds, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteField, serverTimestamp, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where, writeBatch } from 'firebase/firestore';
import { membershipYear } from '../../src/domain/membershipYear';
import { makeEnv, memberUser } from './helpers';

let env: RulesTestEnvironment;

const YEAR = membershipYear(new Date());
/** The membership year that starts in the current calendar year plus `n`. */
const startingIn = (n: number) => {
  const start = new Date().getUTCFullYear() + n;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
};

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
    await setDoc(doc(db, 'users/alice'), memberUser('alice'));
    await setDoc(doc(db, 'users/bob'), memberUser('bob'));
    await setDoc(doc(db, 'users/exec1'), memberUser('exec1', { role: 'exec' }));
    await setDoc(doc(db, 'users/exec2'), memberUser('exec2', { role: 'exec' }));
    await setDoc(doc(db, 'users/owner1'), memberUser('owner1', { role: 'owner' }));
    await setDoc(doc(db, 'users/owner2'), memberUser('owner2', { role: 'owner' }));
    await setDoc(doc(db, `memberships/${YEAR}_alice`), {
      uid: 'alice', year: YEAR, method: 'cash', markedBy: 'exec1', paidAt: new Date(),
    });
    await setDoc(doc(db, `memberships/${YEAR}_bob`), {
      uid: 'bob', year: YEAR, method: 'cash', markedBy: 'exec1', paidAt: new Date(),
    });
    await setDoc(doc(db, 'importedMembers/a@b.com'), { name: 'A', email: 'a@b.com', year: YEAR, claimedBy: null });
    await setDoc(doc(db, 'events/e1'), { name: 'Night', date: '2026-10-01', createdBy: 'exec1', nonMemberCount: 0 });
    await setDoc(doc(db, 'events/e1/checkins/alice'), { uid: 'alice', name: 'alice', scannedAt: new Date(), scannedBy: 'exec1' });
    await setDoc(doc(db, 'partners/p1'), { name: 'Cafe', discount: '10%', category: 'food', address: null, url: null, hidden: false, sortOrder: 1 });
    await setDoc(doc(db, 'partners/p2'), { name: 'Secret', discount: '5%', category: 'food', address: null, url: null, hidden: true, sortOrder: 2 });
  });
});

const as = (uid: string) => env.authenticatedContext(uid, { email: `${uid}@example.com` }).firestore();
const seedDoc = (path: string, data: Record<string, unknown>) =>
  env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), path), data, { merge: true });
  });
const anon = () => env.unauthenticatedContext().firestore();

const newUser = (extra: Record<string, unknown> = {}) => ({
  name: 'Carol', searchName: 'carol', email: 'carol@example.com', role: 'member',
  photoPath: null, pendingPhotoPath: null, createdAt: serverTimestamp(), ...extra,
});

describe('users create', () => {
  it('allows a member to create their own valid doc', async () => {
    await assertSucceeds(setDoc(doc(as('carol'), 'users/carol'), newUser()));
  });
  it('denies role exec or owner', async () => {
    await assertFails(setDoc(doc(as('carol'), 'users/carol'), newUser({ role: 'exec' })));
    await assertFails(setDoc(doc(as('carol'), 'users/carol'), newUser({ role: 'owner' })));
  });
  it('denies a createdAt that is not the server time', async () => {
    await assertFails(setDoc(doc(as('carol'), 'users/carol'), newUser({ createdAt: new Date('2020-01-01') })));
    await assertFails(setDoc(doc(as('carol'), 'users/carol'), newUser({ createdAt: null })));
  });
  it.each(['name', 'searchName', 'email', 'role', 'photoPath', 'pendingPhotoPath', 'createdAt'])('denies a doc without %s', async (key) => {
    const data: Record<string, unknown> = newUser();
    delete data[key];
    await assertFails(setDoc(doc(as('carol'), 'users/carol'), data));
  });
  it('denies a searchName that is not the name', async () => {
    await assertFails(setDoc(doc(as('carol'), 'users/carol'), newUser({ searchName: 'mei chen' })));
    await assertFails(setDoc(doc(as('carol'), 'users/carol'), newUser({ searchName: '' })));
    await assertFails(setDoc(doc(as('carol'), 'users/carol'), newUser({ name: 'José', searchName: 'mosé' })));
  });
  it('denies non-null photoPath', async () => {
    await assertFails(setDoc(doc(as('carol'), 'users/carol'), newUser({ photoPath: 'photos/carol/x.jpg' })));
  });
  it('denies mismatched email', async () => {
    await assertFails(setDoc(doc(as('carol'), 'users/carol'), newUser({ email: 'other@example.com' })));
  });
  it("denies pendingPhotoPath in another user's folder", async () => {
    await assertFails(setDoc(doc(as('carol'), 'users/carol'), newUser({ pendingPhotoPath: 'photos/bob/1.jpg' })));
  });
  it('allows pendingPhotoPath in own folder', async () => {
    await assertSucceeds(setDoc(doc(as('carol'), 'users/carol'), newUser({ pendingPhotoPath: 'photos/carol/1.jpg' })));
  });
  it('denies extra keys', async () => {
    await assertFails(setDoc(doc(as('carol'), 'users/carol'), newUser({ isAdmin: true })));
  });
  it("denies creating someone else's doc", async () => {
    await assertFails(setDoc(doc(as('carol'), 'users/dave'), newUser()));
  });
  it('denies unauthenticated create', async () => {
    await assertFails(setDoc(doc(anon(), 'users/carol'), newUser()));
  });
});

describe('users update', () => {
  it('member can update name, searchName, pendingPhotoPath', async () => {
    await assertSucceeds(updateDoc(doc(as('alice'), 'users/alice'), { name: 'Al', searchName: 'al', pendingPhotoPath: 'photos/alice/1.jpg' }));
  });
  it("member cannot point pendingPhotoPath at another user's folder", async () => {
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { pendingPhotoPath: 'photos/bob/1.jpg' }));
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { pendingPhotoPath: 'anything' }));
  });
  it('member can clear pendingPhotoPath', async () => {
    await assertSucceeds(updateDoc(doc(as('alice'), 'users/alice'), { pendingPhotoPath: null }));
  });
  it('exec cannot set role to an invalid value', async () => {
    await assertFails(updateDoc(doc(as('exec1'), 'users/alice'), { role: 'admin' }));
  });
  it('member cannot change role', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { role: 'exec' }));
  });
  it('member cannot change photoPath', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { photoPath: 'photos/alice/1.jpg' }));
  });
  it('member cannot change email', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { email: 'x@y.com' }));
  });
  it('member cannot update another member', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'users/bob'), { name: 'Hacked' }));
  });
  it('member cannot delete own doc', async () => {
    await assertFails(deleteDoc(doc(as('alice'), 'users/alice')));
  });
  it('an exec can approve a pending photo', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'users/bob'), { pendingPhotoPath: 'photos/bob/1.jpg' });
    });
    await assertSucceeds(updateDoc(doc(as('exec1'), 'users/bob'), { photoPath: 'photos/bob/1.jpg', pendingPhotoPath: null }));
  });
  describe('exec photoPath must be null, unchanged, or the pending photo in the member folder', () => {
    const seed = (data: Record<string, unknown>) =>
      env.withSecurityRulesDisabled(async (ctx) => {
        await updateDoc(doc(ctx.firestore(), 'users/bob'), data);
      });
    it('denies a photoPath that is not the pending photo, even in the member folder', async () => {
      await seed({ pendingPhotoPath: 'photos/bob/2.jpg' });
      await assertFails(updateDoc(doc(as('exec1'), 'users/bob'), { photoPath: 'photos/bob/1.jpg', pendingPhotoPath: null }));
    });
    it('denies approving a pending photo that sits in another member folder', async () => {
      await seed({ pendingPhotoPath: 'photos/mallory/1.jpg' });
      await assertFails(updateDoc(doc(as('exec1'), 'users/bob'), { photoPath: 'photos/mallory/1.jpg', pendingPhotoPath: null }));
    });
    it('only an owner can clear the approved photo', async () => {
      await seed({ photoPath: 'photos/bob/1.jpg' });
      await assertFails(updateDoc(doc(as('exec1'), 'users/bob'), { photoPath: null }));
      await assertSucceeds(updateDoc(doc(as('owner1'), 'users/bob'), { photoPath: null }));
    });
    it('allows other edits that leave photoPath unchanged', async () => {
      await seed({ photoPath: 'photos/bob/1.jpg', pendingPhotoPath: 'photos/bob/2.jpg' });
      await assertSucceeds(updateDoc(doc(as('owner1'), 'users/bob'), { role: 'exec' }));
      await assertSucceeds(updateDoc(doc(as('owner1'), 'users/bob'), { name: 'Robert', searchName: 'robert' }));
    });
    it('allows rejecting the pending photo and leaves the approved one', async () => {
      await seed({ photoPath: 'photos/bob/1.jpg', pendingPhotoPath: 'photos/bob/2.jpg' });
      await assertSucceeds(updateDoc(doc(as('exec1'), 'users/bob'), { pendingPhotoPath: null }));
    });
    it('denies setting a pending photo for someone else, even one in their folder', async () => {
      await assertFails(updateDoc(doc(as('exec1'), 'users/bob'), { pendingPhotoPath: 'photos/bob/9.jpg' }));
      await assertFails(updateDoc(doc(as('exec1'), 'users/bob'), { pendingPhotoPath: 'photos/exec1/9.jpg' }));
      await seed({ pendingPhotoPath: 'photos/bob/2.jpg' });
      await assertFails(updateDoc(doc(as('owner1'), 'users/bob'), { pendingPhotoPath: 'photos/bob/9.jpg' }));
    });
    it('denies approving a photo but leaving it pending, where a later reject would delete the approved file', async () => {
      await seed({ pendingPhotoPath: 'photos/bob/2.jpg' });
      await assertFails(updateDoc(doc(as('exec1'), 'users/bob'), { photoPath: 'photos/bob/2.jpg' }));
    });
    it('an exec cannot approve their own photo', async () => {
      await seedDoc('users/exec1', { pendingPhotoPath: 'photos/exec1/1.jpg' });
      await assertFails(updateDoc(doc(as('exec1'), 'users/exec1'), { photoPath: 'photos/exec1/1.jpg', pendingPhotoPath: null }));
      await assertSucceeds(updateDoc(doc(as('exec2'), 'users/exec1'), { photoPath: 'photos/exec1/1.jpg', pendingPhotoPath: null }));
    });
  });
  describe('roles', () => {
    const setRole = (by: string, uid: string, role: string) => updateDoc(doc(as(by), `users/${uid}`), { role });
    it.each([
      ['owner1', 'alice', 'exec'],
      ['owner1', 'exec1', 'member'],
    ])('%s can change %s to %s', async (by, uid, role) => {
      await assertSucceeds(setRole(by, uid, role));
    });
    it.each([
      ['exec1', 'alice', 'exec'],
      ['exec1', 'exec2', 'member'],
      ['exec1', 'owner1', 'member'],
      ['exec1', 'owner1', 'exec'],
      ['owner1', 'owner2', 'exec'],
      ['owner1', 'owner2', 'member'],
      ['exec1', 'exec1', 'member'],
      ['exec1', 'exec1', 'owner'],
      ['owner1', 'owner1', 'exec'],
      ['alice', 'alice', 'owner'],
      ['alice', 'alice', 'exec'],
      ['alice', 'exec1', 'member'],
      // The owner is set by hand only.
      ['exec1', 'alice', 'owner'],
      ['owner1', 'alice', 'owner'],
      ['owner1', 'exec1', 'owner'],
    ])('%s cannot change %s to %s', async (by, uid, role) => {
      await assertFails(setRole(by, uid, role));
    });
    it('an exec can still review an owner photo without touching the role', async () => {
      await seedDoc('users/owner1', { pendingPhotoPath: 'photos/owner1/1.jpg' });
      await assertSucceeds(updateDoc(doc(as('exec1'), 'users/owner1'), { photoPath: 'photos/owner1/1.jpg', pendingPhotoPath: null }));
    });
    it('nobody can delete a user doc', async () => {
      await assertFails(deleteDoc(doc(as('owner1'), 'users/alice')));
      await assertFails(deleteDoc(doc(as('exec1'), 'users/alice')));
    });
  });
  describe('the name is locked once a photo is approved', () => {
    beforeEach(() => seedDoc('users/alice', { photoPath: 'photos/alice/1.jpg' }));
    it('the member cannot rename themselves', async () => {
      await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { name: 'Bob', searchName: 'bob' }));
      await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { searchName: 'bob' }));
      await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { name: 'Bob', searchName: 'bob', pendingPhotoPath: 'photos/alice/2.jpg' }));
    });
    it('the member can still send a new photo', async () => {
      await assertSucceeds(updateDoc(doc(as('alice'), 'users/alice'), { pendingPhotoPath: 'photos/alice/2.jpg' }));
    });
    it('an owner can correct it, an exec cannot', async () => {
      await assertFails(updateDoc(doc(as('exec1'), 'users/alice'), { name: 'Alicia', searchName: 'alicia' }));
      await assertSucceeds(updateDoc(doc(as('owner1'), 'users/alice'), { name: 'Alice', searchName: 'alice' }));
    });
  });
  describe('the name is locked once a payment is recorded, photo or not', () => {
    beforeEach(() => seedDoc('users/alice', { memberNo: 7 }));
    it('the member cannot rename themselves to a friend who then shows their own ID', async () => {
      await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { name: 'Bob', searchName: 'bob' }));
    });
    it('the member can still send a photo, and an owner can correct the name', async () => {
      await assertSucceeds(updateDoc(doc(as('alice'), 'users/alice'), { pendingPhotoPath: 'photos/alice/2.jpg' }));
      await assertSucceeds(updateDoc(doc(as('owner1'), 'users/alice'), { name: 'Alicia', searchName: 'alicia' }));
    });
  });
  it("an exec's own name is locked from the start, photo or not", async () => {
    await assertFails(updateDoc(doc(as('exec1'), 'users/exec1'), { name: 'Xia', searchName: 'xia' }));
    await assertSucceeds(updateDoc(doc(as('exec1'), 'users/exec1'), { pendingPhotoPath: 'photos/exec1/1.jpg' }));
    await assertSucceeds(updateDoc(doc(as('owner1'), 'users/exec1'), { name: 'Xia', searchName: 'xia' }));
  });
  it('a photo path is short: every exec list downloads it', async () => {
    const long = `photos/alice/${'a'.repeat(300)}.jpg`;
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { pendingPhotoPath: long }));
    await assertFails(setDoc(doc(as('carol'), 'users/carol'), newUser({ pendingPhotoPath: `photos/carol/${'a'.repeat(300)}.jpg` })));
  });
  it('renaming needs a matching searchName', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { name: 'Al' }));
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { searchName: 'al' }));
    await assertFails(updateDoc(doc(as('owner1'), 'users/alice'), { name: 'Al', searchName: 'bob' }));
  });
  it('an old doc whose searchName does not match can still get a photo reviewed', async () => {
    await seedDoc('users/bob', { searchName: 'BOBBY', pendingPhotoPath: 'photos/bob/1.jpg' });
    await assertSucceeds(updateDoc(doc(as('exec1'), 'users/bob'), { photoPath: 'photos/bob/1.jpg', pendingPhotoPath: null }));
  });
  it('exec cannot change own role', async () => {
    await assertFails(updateDoc(doc(as('exec1'), 'users/exec1'), { role: 'member' }));
  });
  it('exec cannot change email of another user', async () => {
    await assertFails(updateDoc(doc(as('exec1'), 'users/alice'), { email: 'x@y.com' }));
  });
});

// The exec screens sort members with name.localeCompare, so one member with a non-string name would
// break member search and the photo-approval list for every exec.
describe('user names must be non-empty strings of at most 100 characters', () => {
  const long = 'x'.repeat(101);
  it('denies creating a doc with a non-string, empty or over-long name', async () => {
    await assertFails(setDoc(doc(as('carol'), 'users/carol'), newUser({ name: 42 })));
    await assertFails(setDoc(doc(as('carol'), 'users/carol'), newUser({ name: '' })));
    await assertFails(setDoc(doc(as('carol'), 'users/carol'), newUser({ name: long })));
    await assertFails(setDoc(doc(as('carol'), 'users/carol'), newUser({ searchName: ['carol'] })));
  });
  // Rules' lower() only lowercases ASCII, unlike JS toLowerCase(), so the rule compares the ASCII letters only.
  // These names must always be accepted with the client's searchName.
  it.each(['José Álvarez', 'Ørsted', 'İstanbul', 'Straße', 'ÇAĞLAR Ünal', 'Łukasz', 'ΣΊΣΥΦΟΣ', '李明', '\u212Aelvin'])(
    'allows a sign-up with the accented name %s',
    async (name) => {
      await assertSucceeds(setDoc(doc(as('carol'), 'users/carol'), newUser({ name, searchName: name.toLowerCase() })));
    },
  );
  it('allows a 100-character name', async () => {
    const name = 'y'.repeat(100);
    await assertSucceeds(setDoc(doc(as('carol'), 'users/carol'), newUser({ name, searchName: name })));
  });
  it('denies a member renaming themselves to a non-string, empty or over-long name', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { name: { first: 'Al' } }));
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { name: '' }));
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { name: long }));
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { searchName: 7 }));
  });
  it('denies an owner giving another member a non-string name', async () => {
    await assertFails(updateDoc(doc(as('owner1'), 'users/bob'), { name: null }));
  });
});

describe('member numbers', () => {
  const COUNTER = 'counters/members';
  type Write = [path: string, data: Record<string, unknown>];
  /** All in one write. Merges, so it works whether or not the counter is there yet. */
  const save = (by: string, ...writes: Write[]) => {
    const db = as(by);
    const batch = writeBatch(db);
    for (const [path, data] of writes) batch.set(doc(db, path), data, { merge: true });
    return batch.commit();
  };
  const give = (by: string, uid: string, no: number, counter: Record<string, unknown> = { next: no + 1, lastUid: uid }) =>
    save(by, [`users/${uid}`, { memberNo: no }], [COUNTER, counter]);

  it('an exec or owner gives number 1 when there is no counter yet, then 2', async () => {
    await assertFails(give('exec1', 'alice', 2));
    await assertSucceeds(give('exec1', 'alice', 1));
    await assertSucceeds(give('owner1', 'bob', 2));
  });

  describe('with 142 up next', () => {
    beforeEach(() => seedDoc(COUNTER, { next: 142, lastUid: 'x' }));

    it('an exec gives exactly 142, to someone else or to themselves', async () => {
      await assertSucceeds(give('exec1', 'alice', 142));
      await assertSucceeds(give('exec1', 'exec1', 143));
    });
    it('a member cannot give a number to themselves or anyone', async () => {
      await assertFails(give('alice', 'alice', 142));
      await assertFails(give('alice', 'bob', 142));
      await assertFails(save('alice', ['users/alice', { memberNo: 142 }]));
      await assertFails(save('alice', [COUNTER, { next: 143, lastUid: 'alice' }]));
      await assertFails(setDoc(doc(as('carol'), 'users/carol'), newUser({ memberNo: 142 })));
      await assertFails(setDoc(doc(as('carol'), 'users/carol'), newUser({ memberNo: null })));
    });
    it.each([1, 141, 143, 142.5, '142', null])('an exec cannot give %p instead', async (no) => {
      await assertFails(save('exec1', ['users/alice', { memberNo: no }], [COUNTER, { next: 143, lastUid: 'alice' }]));
      await assertFails(save('exec1', ['users/alice', { memberNo: no }]));
    });
    it('an exec cannot give a number without moving the counter by exactly one', async () => {
      await assertFails(save('exec1', ['users/alice', { memberNo: 142 }]));
      for (const next of [142, 144, 1]) await assertFails(give('exec1', 'alice', 142, { next, lastUid: 'alice' }));
    });
    it('an exec cannot give one number to two people', async () => {
      await assertFails(save('exec1', ['users/alice', { memberNo: 142 }], ['users/bob', { memberNo: 142 }], [COUNTER, { next: 143, lastUid: 'alice' }]));
    });
    it('nobody can change or clear a number', async () => {
      await seedDoc('users/alice', { memberNo: 7 });
      for (const by of ['alice', 'exec1', 'owner1']) {
        await assertFails(give(by, 'alice', 142));
        await assertFails(save(by, ['users/alice', { memberNo: null }]));
        await assertFails(updateDoc(doc(as(by), 'users/alice'), { memberNo: deleteField() }));
      }
      await seedDoc('users/exec1', { memberNo: 8 });
      await assertFails(give('exec1', 'exec1', 142));
      // Everything else about them can still change.
      await assertSucceeds(updateDoc(doc(as('owner1'), 'users/alice'), { role: 'exec' }));
    });
    it('the counter cannot move alone, go back, point at the wrong person, hold more, or be deleted', async () => {
      await seedDoc('users/bob', { memberNo: 142 });
      for (const by of ['exec1', 'owner1']) {
        await assertFails(save(by, [COUNTER, { next: 143, lastUid: 'alice' }]));
        await assertFails(save(by, [COUNTER, { next: 143, lastUid: 'bob' }])); // has 142, but not from this write
        await assertFails(save(by, [COUNTER, { next: 143 }]));
        await assertFails(save(by, [COUNTER, { next: 1 }]));
        await assertFails(give(by, 'alice', 142, { next: 143, lastUid: 'bob' }));
        await assertFails(give(by, 'alice', 142, { next: 143, lastUid: 'alice', more: 1 }));
        await assertFails(deleteDoc(doc(as(by), COUNTER)));
      }
    });
    it('only execs read the counter, and no other counter exists', async () => {
      await assertSucceeds(getDoc(doc(as('exec1'), COUNTER)));
      await assertFails(getDoc(doc(as('alice'), COUNTER)));
      await assertFails(getDoc(doc(anon(), COUNTER)));
      await assertFails(save('exec1', ['counters/other', { next: 2, lastUid: 'alice' }]));
    });
  });
});

describe('users read', () => {
  it('member reads own doc', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'users/alice')));
  });
  it("member cannot read another's doc", async () => {
    await assertFails(getDoc(doc(as('alice'), 'users/bob')));
  });
  it('member cannot list users', async () => {
    await assertFails(getDocs(collection(as('alice'), 'users')));
  });
  it('exec reads any user', async () => {
    await assertSucceeds(getDoc(doc(as('exec1'), 'users/bob')));
    await assertSucceeds(getDocs(collection(as('exec1'), 'users')));
  });
  it('unauthenticated cannot read', async () => {
    await assertFails(getDoc(doc(anon(), 'users/alice')));
  });
});

describe('memberships', () => {
  const m = (uid: string, over: Record<string, unknown> = {}) => ({
    uid, year: YEAR, method: 'cash', markedBy: 'exec1', markedByName: null, paidAt: serverTimestamp(), voidedAt: null, voidedBy: null, ...over,
  });
  it('member cannot create own membership', async () => {
    await assertFails(setDoc(doc(as('carol'), `memberships/${YEAR}_carol`), m('carol', { markedBy: 'carol' })));
  });
  it('member cannot update or delete membership', async () => {
    await assertFails(updateDoc(doc(as('alice'), `memberships/${YEAR}_alice`), { method: 'etransfer' }));
    await assertFails(deleteDoc(doc(as('alice'), `memberships/${YEAR}_alice`)));
  });
  it('exec can create cash and etransfer', async () => {
    await assertSucceeds(setDoc(doc(as('exec1'), `memberships/${YEAR}_carol`), m('carol')));
    await assertSucceeds(setDoc(doc(as('exec1'), `memberships/${YEAR}_dave`), m('dave', { method: 'etransfer' })));
  });
  it('exec can create imported when markedBy is their own uid', async () => {
    await assertSucceeds(setDoc(doc(as('exec1'), `memberships/${YEAR}_carol`), m('carol', { method: 'imported', idChecked: true })));
  });
  it('exec cannot create imported with null or another exec as markedBy', async () => {
    await assertFails(setDoc(doc(as('exec1'), `memberships/${YEAR}_carol`), m('carol', { method: 'imported', idChecked: true, markedBy: null })));
    await assertFails(setDoc(doc(as('exec1'), `memberships/${YEAR}_carol`), m('carol', { method: 'imported', idChecked: true, markedBy: 'exec2' })));
  });
  it('member cannot create an imported membership', async () => {
    await assertFails(setDoc(doc(as('carol'), `memberships/${YEAR}_carol`), m('carol', { method: 'imported', idChecked: true, markedBy: 'carol' })));
  });
  describe('an imported payment says why nobody is paying now', () => {
    const create = (over: Record<string, unknown>, by = 'exec1') => setDoc(doc(as(by), `memberships/${YEAR}_carol`), m('carol', { markedBy: by, ...over }));
    it('is refused with neither field, as a phone on the old app sends it', async () => {
      await assertFails(create({ method: 'imported' }));
    });
    it.each(['idChecked', 'carriedOver'])('is accepted with %s alone, from an owner', async (field) => {
      await assertSucceeds(create({ method: 'imported', [field]: true }, 'owner1'));
    });
    it('an exec has to have checked the ID: only an owner imports, and so carries a match over', async () => {
      await assertFails(create({ method: 'imported', carriedOver: true }));
      await assertFails(create({ method: 'imported', idChecked: true, carriedOver: true }));
      await assertSucceeds(create({ method: 'imported', idChecked: true }));
    });
    it.each(['idChecked', 'carriedOver'])('takes only true for %s', async (field) => {
      for (const value of [false, null, 'true', 1]) {
        await assertFails(create({ method: 'imported', [field]: value }, 'owner1'));
        const other = field === 'idChecked' ? 'carriedOver' : 'idChecked';
        await assertFails(create({ method: 'imported', [other]: true, [field]: value }, 'owner1'));
      }
    });
    it.each(['cash', 'etransfer'])('%s needs neither field, and may carry neither', async (method) => {
      for (const field of ['idChecked', 'carriedOver']) {
        for (const value of [true, false, null]) await assertFails(create({ method, [field]: value }));
      }
      await assertSucceeds(create({ method })); // the shape the old app sends
    });
    it('the fields cannot be added to a payment already saved', async () => {
      await assertFails(updateDoc(doc(as('exec1'), `memberships/${YEAR}_alice`), { idChecked: true }));
    });
  });
  it('exec must set markedBy to own uid', async () => {
    await assertFails(setDoc(doc(as('exec1'), `memberships/${YEAR}_carol`), m('carol', { markedBy: 'exec2' })));
  });
  it('doc id must equal year_uid', async () => {
    await assertFails(setDoc(doc(as('exec1'), `memberships/${YEAR}_wrong`), m('carol')));
  });
  it('from an owner, accepts a year starting this calendar year or last', async () => {
    for (const year of [startingIn(-1), startingIn(0)]) {
      await assertSucceeds(setDoc(doc(as('owner1'), `memberships/${year}_carol`), m('carol', { year, markedBy: 'owner1' })));
    }
  });
  it('from an exec, accepts only the year going on now', async () => {
    for (const year of [startingIn(-1), startingIn(0)]) {
      const save = setDoc(doc(as('exec1'), `memberships/${year}_carol`), m('carol', { year }));
      await (year === YEAR ? assertSucceeds(save) : assertFails(save));
    }
  });
  it('denies any other year, as a wrong device clock would give', async () => {
    for (const year of [startingIn(-2), startingIn(1), startingIn(10), '2099-00', '1999-00']) {
      await assertFails(setDoc(doc(as('owner1'), `memberships/${year}_carol`), m('carol', { year, markedBy: 'owner1' })));
    }
  });
  const start = YEAR.slice(0, 4);
  it.each([`${start}-${start.slice(2)}`, `${start}-99`, YEAR.slice(2), `${start}-${Number(start) + 1}`, start, 'abcd-ef', `${YEAR} `, ''])(
    'denies the invalid year %p',
    async (year) => {
      await assertFails(setDoc(doc(as('owner1'), `memberships/${year}_carol`), m('carol', { year, markedBy: 'owner1' })));
    },
  );
  it('denies a non-string year or uid', async () => {
    await assertFails(setDoc(doc(as('exec1'), `memberships/${YEAR}_carol`), m('carol', { year: 2026 })));
    await assertFails(setDoc(doc(as('exec1'), `memberships/${YEAR}_carol`), m('carol', { uid: 42 })));
  });
  it('denies extra or missing fields', async () => {
    await assertFails(setDoc(doc(as('exec1'), `memberships/${YEAR}_carol`), m('carol', { extra: true })));
    await assertFails(setDoc(doc(as('exec1'), `memberships/${YEAR}_carol`), m('carol', { previous: [] })));
    await assertFails(setDoc(doc(as('exec1'), `memberships/${YEAR}_carol`), m('carol', { note: 'free' })));
    const { paidAt: _p, ...noPaidAt } = m('carol');
    await assertFails(setDoc(doc(as('exec1'), `memberships/${YEAR}_carol`), noPaidAt));
    const { markedBy: _b, ...noMarkedBy } = m('carol');
    await assertFails(setDoc(doc(as('exec1'), `memberships/${YEAR}_carol`), noMarkedBy));
  });
  it('denies a new payment with bad void fields or a bad name for who marked it', async () => {
    const bad = [
      { voidedAt: serverTimestamp(), voidedBy: 'exec1' }, { voidedAt: serverTimestamp() }, { voidedBy: 'exec1' },
      { markedByName: '' }, { markedByName: 5 }, { markedByName: 'x'.repeat(101) },
    ];
    for (const over of bad) await assertFails(setDoc(doc(as('exec1'), `memberships/${YEAR}_carol`), m('carol', over)));
    for (const key of ['voidedAt', 'voidedBy', 'markedByName']) {
      const data: Record<string, unknown> = m('carol');
      delete data[key];
      await assertFails(setDoc(doc(as('exec1'), `memberships/${YEAR}_carol`), data));
    }
  });
  it('allows a payment without the name of who marked it', async () => {
    await assertSucceeds(setDoc(doc(as('exec1'), `memberships/${YEAR}_carol`), m('carol', { markedByName: null })));
  });
  it("only takes the exec's own name", async () => {
    const pay = (by: string, uid: string, markedByName: string) =>
      setDoc(doc(as(by), `memberships/${YEAR}_${uid}`), m(uid, { markedBy: by, markedByName }));
    for (const name of ['exec2', 'owner1', 'Somebody Else', 'EXEC1', 'exec1 ']) await assertFails(pay('exec1', 'carol', name));
    await assertFails(pay('owner1', 'carol', 'exec1'));
    await assertSucceeds(pay('exec1', 'carol', 'exec1'));
    await assertSucceeds(pay('owner1', 'dave', 'owner1'));
  });
  it('goes by the name on their profile now, and ignores spaces around it', async () => {
    await seedDoc('users/exec1', { name: ' Xia Li ' });
    const pay = (markedByName: string) => setDoc(doc(as('exec1'), `memberships/${YEAR}_carol`), m('carol', { markedByName }));
    await assertFails(pay('exec1'));
    await assertSucceeds(pay('Xia Li'));
  });
  it('an owner can record a payment', async () => {
    await assertSucceeds(setDoc(doc(as('owner1'), `memberships/${YEAR}_carol`), m('carol', { markedBy: 'owner1' })));
  });
  it('denies a paidAt that is not the server time', async () => {
    await assertFails(setDoc(doc(as('exec1'), `memberships/${YEAR}_carol`), m('carol', { paidAt: new Date('2020-01-01') })));
  });
  it('denies a uid that does not match the doc id', async () => {
    await assertFails(setDoc(doc(as('exec1'), `memberships/${YEAR}_carol`), m('dave')));
  });
  describe('undoing a payment', () => {
    const alicePaid = `memberships/${YEAR}_alice`; // seeded without the void fields, like an old payment
    const voidIt = (by: string, over: Record<string, unknown> = {}) =>
      updateDoc(doc(as(by), alicePaid), { voidedAt: serverTimestamp(), voidedBy: by, ...over });

    it('an exec can void a payment they recorded, and an owner any', async () => {
      await assertFails(voidIt('exec2'));
      await assertSucceeds(voidIt('exec1'));
      await seedDoc(alicePaid, { voidedAt: null, voidedBy: null });
      await assertSucceeds(voidIt('owner1'));
      await seedDoc(alicePaid, { voidedAt: null, voidedBy: null, markedBy: null }); // claimed before importedBy existed
      await assertFails(voidIt('exec1'));
      await assertSucceeds(voidIt('owner1'));
    });
    it('a member cannot, not even their own', async () => {
      await assertFails(voidIt('alice'));
      await assertFails(voidIt('bob'));
    });
    it('denies the wrong voidedBy or a made-up time', async () => {
      await assertFails(voidIt('exec1', { voidedBy: 'exec2' }));
      await assertFails(voidIt('exec1', { voidedBy: null }));
      await assertFails(voidIt('exec1', { voidedAt: new Date('2026-01-01') }));
      await assertFails(updateDoc(doc(as('exec1'), alicePaid), { voidedBy: 'exec1' }));
    });
    it.each([{ method: 'etransfer' }, { paidAt: serverTimestamp() }, { markedBy: 'exec2' }, { uid: 'bob' }, { note: 'x' }])(
      'denies changing %p at the same time',
      async (over) => {
        await assertFails(voidIt('exec1', over));
      },
    );
    it('a live payment cannot be replaced', async () => {
      await assertFails(setDoc(doc(as('exec1'), alicePaid), m('alice', { method: 'etransfer' })));
    });

    describe('once voided', () => {
      beforeEach(() => seedDoc(alicePaid, { voidedAt: new Date('2026-10-01'), voidedBy: 'exec1' }));
      const undone = async () => {
        const old = (await getDoc(doc(as('exec1'), alicePaid))).data()!;
        return { method: 'cash', markedBy: 'exec1', markedByName: null, paidAt: old.paidAt, voidedAt: old.voidedAt, voidedBy: 'exec1', idChecked: null, carriedOver: null };
      };
      it('a new payment can replace it, if the undone one is kept as it was', async () => {
        const previous = [await undone()];
        const pay = (over: Record<string, unknown>) =>
          setDoc(doc(as('exec2'), alicePaid), m('alice', { markedBy: 'exec2', method: 'etransfer', ...over }));
        await assertFails(pay({}));
        await assertFails(pay({ previous: [] }));
        await assertFails(pay({ previous: [{ ...previous[0], voidedBy: 'exec2' }] }));
        await assertFails(pay({ previous: [...previous, ...previous] }));
        await assertSucceeds(pay({ previous }));
      });
      it('a phone on the old app, which keeps the undone one without the new fields, is refused', async () => {
        const { idChecked: _i, carriedOver: _c, ...oldShape } = await undone();
        const pay = (method: string) => setDoc(doc(as('exec1'), alicePaid), m('alice', { method, previous: [oldShape] }));
        await assertFails(pay('cash'));
        await assertFails(pay('imported'));
      });
      it('the kept payment must say what the undone one had', async () => {
        await seedDoc(alicePaid, { method: 'imported', idChecked: true });
        const kept = { ...(await undone()), method: 'imported' };
        const pay = (previous: object[]) => setDoc(doc(as('exec1'), alicePaid), m('alice', { previous }));
        await assertFails(pay([kept])); // null, but it had an ID check
        await assertFails(pay([{ ...kept, idChecked: true, carriedOver: true }]));
        await assertSucceeds(pay([{ ...kept, idChecked: true }]));
      });
      it('the new payment is checked like any other', async () => {
        const previous = [await undone()];
        await assertFails(setDoc(doc(as('exec2'), alicePaid), m('alice', { markedBy: 'exec1', previous })));
        await assertFails(setDoc(doc(as('exec1'), alicePaid), m('alice', { paidAt: new Date('2026-01-01'), previous })));
        await assertFails(setDoc(doc(as('exec1'), alicePaid), m('alice', { markedByName: 'exec2', previous })));
        await assertFails(setDoc(doc(as('exec1'), alicePaid), m('bob', { previous })));
        await assertFails(setDoc(doc(as('exec1'), alicePaid), m('alice', { extra: 1, previous })));
        await assertFails(setDoc(doc(as('alice'), alicePaid), m('alice', { markedBy: 'alice', previous })));
      });
      it('it cannot be un-voided or voided again', async () => {
        await assertFails(updateDoc(doc(as('exec1'), alicePaid), { voidedAt: null, voidedBy: null }));
        await assertFails(voidIt('exec1'));
        await assertFails(voidIt('owner1'));
      });
    });
  });
  it('exec cannot edit or delete memberships', async () => {
    await assertFails(updateDoc(doc(as('exec1'), `memberships/${YEAR}_alice`), { method: 'etransfer' }));
    await assertFails(deleteDoc(doc(as('exec1'), `memberships/${YEAR}_alice`)));
  });
  it('member reads own membership only', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), `memberships/${YEAR}_alice`)));
    await assertFails(getDoc(doc(as('alice'), `memberships/${YEAR}_bob`)));
    await assertSucceeds(getDocs(query(collection(as('alice'), 'memberships'), where('uid', '==', 'alice'))));
    await assertFails(getDocs(collection(as('alice'), 'memberships')));
  });
  it('exec reads all', async () => {
    await assertSucceeds(getDocs(collection(as('exec1'), 'memberships')));
  });
});

describe('importedMembers', () => {
  const entry = (over: Record<string, unknown> = {}) => ({ name: 'C', email: 'c@d.com', year: YEAR, claimedBy: null, importedBy: 'owner1', ...over });
  const create = (by: string, over: Record<string, unknown> = {}, id = 'c@d.com') => setDoc(doc(as(by), `importedMembers/${id}`), entry(over));

  it('exec and owner read, only an owner adds', async () => {
    await assertSucceeds(getDoc(doc(as('exec1'), 'importedMembers/a@b.com')));
    await assertSucceeds(getDocs(collection(as('owner1'), 'importedMembers')));
    await assertFails(create('exec1', { importedBy: 'exec1' }));
    await assertSucceeds(create('owner1'));
  });
  it('member denied', async () => {
    await assertFails(getDoc(doc(as('alice'), 'importedMembers/a@b.com')));
    await assertFails(create('alice', { importedBy: 'alice' }));
    await assertFails(updateDoc(doc(as('alice'), 'importedMembers/a@b.com'), { claimedBy: 'alice', importedBy: 'alice' }));
    await assertFails(deleteDoc(doc(as('alice'), 'importedMembers/a@b.com')));
  });
  it.each([
    { importedBy: 'exec2' }, { importedBy: null }, { claimedBy: 'alice' }, { email: 'other@d.com' }, { name: 5 }, { year: 'soon' },
    { year: '2099-00' }, { extra: 1 }, { previousYears: {} },
  ])('denies adding an entry with %p', async (over) => {
    await assertFails(create('owner1', over));
  });
  it("next season's list can be loaded early, but no later one", async () => {
    await assertSucceeds(create('owner1', { year: startingIn(1) }));
    await assertFails(create('owner1', { year: startingIn(2), email: 'e@d.com' }, 'e@d.com'));
    await assertFails(create('owner1', { year: startingIn(-2), email: 'e@d.com' }, 'e@d.com'));
  });
  it('denies an entry with a field missing, or an email a sign-in could never match', async () => {
    const { importedBy: _i, ...noImporter } = entry();
    await assertFails(setDoc(doc(as('owner1'), 'importedMembers/c@d.com'), noImporter));
    await assertFails(create('owner1', { email: 'C@d.com' }, 'C@d.com'));
  });

  describe('matching an entry to a member', () => {
    const ref = (by: string) => doc(as(by), 'importedMembers/a@b.com');
    it('an owner can match a free entry, and free it again', async () => {
      await assertSucceeds(updateDoc(ref('owner1'), { claimedBy: 'alice', importedBy: 'owner1' }));
      await assertSucceeds(updateDoc(ref('owner1'), { claimedBy: null, importedBy: 'owner1' }));
    });
    describe('by an exec, only together with the payment', () => {
      const CAROL = `memberships/${YEAR}_carol`;
      const payment = (over: Record<string, unknown> = {}) => ({
        uid: 'carol', year: YEAR, method: 'imported', markedBy: 'exec1', markedByName: null, paidAt: serverTimestamp(), voidedAt: null, voidedBy: null, idChecked: true, ...over,
      });
      const entryTo = (claimedBy: string | null, by = 'exec1') => ['importedMembers/a@b.com', { claimedBy, importedBy: by }] as const;
      const save = (by: string, ...writes: (readonly [string, object])[]) => {
        const db = as(by);
        const batch = writeBatch(db);
        for (const [path, data] of writes) batch.set(doc(db, path), data, { merge: true });
        return batch.commit();
      };
      it('matching', async () => {
        await assertFails(save('exec1', entryTo('carol')));
        await assertFails(save('exec1', entryTo('nobody')));
        await assertFails(save('exec1', entryTo('bob'), [CAROL, payment()])); // somebody else's payment
        const { idChecked: _i, ...cash } = payment({ method: 'cash' });
        await assertFails(save('exec1', entryTo('carol'), [CAROL, cash]));
        await assertSucceeds(save('exec1', entryTo('carol'), [CAROL, payment()]));
      });
      it('a payment already there is not enough', async () => {
        await seedDoc(CAROL, payment({ paidAt: new Date('2026-10-01') }));
        await assertFails(save('exec1', entryTo('carol')));
      });
      it('freeing', async () => {
        await seedDoc(CAROL, payment({ paidAt: new Date('2026-10-01') }));
        await seedDoc('importedMembers/a@b.com', { claimedBy: 'carol' });
        const undo = (by: string) => [CAROL, { voidedAt: serverTimestamp(), voidedBy: by }] as const;
        await assertFails(save('exec1', entryTo(null)));
        await assertFails(save('exec2', entryTo(null, 'exec2'), undo('exec2')));
        await assertSucceeds(save('exec1', entryTo(null), undo('exec1')));
        await assertFails(save('exec1', entryTo(null))); // free already, and the undo is done
      });
      it('and never to another year, name or member', async () => {
        await assertFails(save('exec1', ['importedMembers/a@b.com', { claimedBy: 'carol', importedBy: 'exec1', year: startingIn(1) }], [CAROL, payment()]));
        await assertFails(save('exec1', ['importedMembers/a@b.com', { claimedBy: 'carol', importedBy: 'exec1', name: 'Carol' }], [CAROL, payment()]));
        await seedDoc('importedMembers/a@b.com', { claimedBy: 'bob' });
        await assertFails(save('exec1', entryTo('carol'), [CAROL, payment()]));
      });
    });
    it('but not move it from one member to another, or change anything else with it', async () => {
      await assertFails(updateDoc(ref('owner1'), { claimedBy: 'alice', importedBy: 'owner1', name: 'Alice' }));
      await assertFails(updateDoc(ref('owner1'), { claimedBy: 7, importedBy: 'owner1' }));
      await assertFails(updateDoc(ref('owner1'), { claimedBy: 'alice', importedBy: 'exec1' }));
      await seedDoc('importedMembers/a@b.com', { claimedBy: 'alice' });
      await assertFails(updateDoc(ref('owner1'), { claimedBy: 'bob', importedBy: 'owner1' }));
      await assertSucceeds(updateDoc(ref('owner1'), { claimedBy: 'alice', importedBy: 'owner1' })); // same member again
    });
  });

  describe('renewing an entry from an earlier year', () => {
    const old = { name: 'C', email: 'c@d.com', year: '2000-01', claimedBy: 'alice' };
    const previousYears = { '2000-01': { name: 'C', claimedBy: 'alice' } };
    beforeEach(() => seedDoc('importedMembers/c@d.com', old));
    it('is for owners only', async () => {
      await assertFails(create('exec1', { previousYears, importedBy: 'exec1' }));
    });
    it('is allowed when the old year is kept', async () => {
      await assertSucceeds(create('owner1', { previousYears }));
    });
    it('can stay with the same member', async () => {
      await assertSucceeds(create('owner1', { previousYears, claimedBy: 'alice' }));
    });
    it('is denied when the old year is lost, or it goes to someone else', async () => {
      await assertFails(create('owner1'));
      await assertFails(create('owner1', { previousYears: {} }));
      await assertFails(create('owner1', { previousYears, claimedBy: 'bob' }));
      await assertFails(create('owner1', { previousYears, importedBy: 'exec1' }));
    });
    it("this year's entry cannot be overwritten", async () => {
      await seedDoc('importedMembers/c@d.com', { ...old, year: YEAR });
      await assertFails(create('owner1', { previousYears }));
    });
  });

  it('only an owner can delete an entry', async () => {
    await assertFails(deleteDoc(doc(as('exec1'), 'importedMembers/a@b.com')));
    await assertSucceeds(deleteDoc(doc(as('owner1'), 'importedMembers/a@b.com')));
  });
});

describe('events', () => {
  const event = (over: Record<string, unknown> = {}) => ({ name: 'Gala', date: '2026-11-05', createdBy: 'owner1', nonMemberCount: 0, ...over });
  const create = (by: string, over: Record<string, unknown> = {}) => setDoc(doc(as(by), 'events/new'), event(over));

  it('exec and owner read, only an owner creates', async () => {
    await assertSucceeds(getDoc(doc(as('exec1'), 'events/e1')));
    await assertFails(create('exec1', { createdBy: 'exec1' }));
    await assertSucceeds(create('owner1'));
    await assertSucceeds(setDoc(doc(as('owner1'), 'events/o'), event({ createdBy: 'owner1', name: 'x'.repeat(120) })));
  });
  it('member cannot read or write', async () => {
    await assertFails(getDoc(doc(as('alice'), 'events/e1')));
    await assertFails(create('alice', { createdBy: 'alice' }));
    await assertFails(updateDoc(doc(as('alice'), 'events/e1'), { nonMemberCount: 3 }));
    await assertFails(deleteDoc(doc(as('alice'), 'events/e1')));
  });
  it.each([
    { name: '' }, { name: '   ' }, { name: 'x'.repeat(121) }, { name: 5 }, { date: '5 Nov 2026' }, { date: '2026-11-5' }, { date: new Date() },
    { createdBy: 'exec2' }, { nonMemberCount: 5 }, { nonMemberCount: null }, { nonMemberCount: -1 }, { nonMemberCount: 1.5 }, { nonMemberCount: '0' }, { extra: true },
  ])('denies creating an event with %p', async (over) => {
    await assertFails(create('owner1', over));
  });
  it.each(['name', 'date', 'createdBy'] as const)('denies creating an event with no %s', async (field) => {
    const { [field]: _left, ...rest } = event();
    await assertFails(setDoc(doc(as('owner1'), 'events/new'), rest));
  });
  it('an owner can change the name and date, but not to junk, and nothing else; an exec cannot', async () => {
    await assertFails(updateDoc(doc(as('exec1'), 'events/e1'), { name: 'Late night', date: '2026-10-02' }));
    const ref = doc(as('owner1'), 'events/e1');
    await assertFails(updateDoc(ref, { nonMemberCount: 3 }));
    await assertSucceeds(updateDoc(ref, { name: 'Late night', date: '2026-10-02' }));
    await assertFails(updateDoc(ref, { nonMemberCount: -1 }));
    await assertFails(updateDoc(ref, { nonMemberCount: 'many' }));
    await assertFails(updateDoc(ref, { name: '' }));
    await assertFails(updateDoc(ref, { date: 'tomorrow' }));
    await assertFails(updateDoc(ref, { createdBy: 'exec2' }));
    await assertFails(updateDoc(ref, { extra: 1 }));
  });
  it('only an owner can delete an event', async () => {
    await assertFails(deleteDoc(doc(as('exec1'), 'events/e1')));
    await assertSucceeds(deleteDoc(doc(as('owner1'), 'events/e1')));
  });
});

describe('check-ins', () => {
  const checkin = (over: Record<string, unknown> = {}) => ({ uid: 'bob', name: 'bob', scannedAt: serverTimestamp(), scannedBy: 'exec1', ...over });
  const create = (by: string, over: Record<string, unknown> = {}, path = 'events/e1/checkins/bob') => setDoc(doc(as(by), path), checkin(over));

  it('exec and owner read and record', async () => {
    await assertSucceeds(getDoc(doc(as('exec1'), 'events/e1/checkins/alice')));
    await assertSucceeds(create('exec1'));
    await seedDoc('users/carol', memberUser('carol', { name: 'carol' }));
    await seedDoc(`memberships/${YEAR}_carol`, { uid: 'carol', year: YEAR, method: 'cash', markedBy: 'exec1', paidAt: new Date() });
    await assertSucceeds(setDoc(doc(as('owner1'), 'events/e1/checkins/carol'), checkin({ uid: 'carol', name: 'carol', scannedBy: 'owner1' })));
  });
  it('member cannot read or write attendance, their own included', async () => {
    await assertFails(getDoc(doc(as('alice'), 'events/e1/checkins/alice')));
    await assertFails(getDocs(collection(as('alice'), 'events/e1/checkins')));
    await assertFails(create('bob', { scannedBy: 'bob' }));
  });
  it.each([
    { scannedBy: 'exec2' }, { scannedBy: '' }, { scannedAt: new Date('2026-10-01') }, { uid: 'alice' }, { name: null }, { name: '' }, { extra: 1 },
  ])('denies a check-in with %p', async (over) => {
    await assertFails(create('exec1', over));
  });
  it('denies a check-in for an event that does not exist', async () => {
    await assertFails(create('exec1', {}, 'events/nope/checkins/bob'));
  });
  it('nobody can change one, and only an owner can delete one', async () => {
    const path = 'events/e1/checkins/alice';
    await assertFails(updateDoc(doc(as('exec1'), path), { scannedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as('exec1'), path), checkin({ uid: 'alice' })));
    await assertFails(updateDoc(doc(as('owner1'), path), { name: 'x' }));
    await assertFails(deleteDoc(doc(as('exec1'), path)));
    await assertSucceeds(deleteDoc(doc(as('owner1'), path)));
  });
});

describe('partners', () => {
  it('member reads visible partner and filtered query', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'partners/p1')));
    await assertSucceeds(getDocs(query(collection(as('alice'), 'partners'), where('hidden', '==', false))));
  });
  it('member cannot read hidden partner or unfiltered list', async () => {
    await assertFails(getDoc(doc(as('alice'), 'partners/p2')));
    await assertFails(getDocs(collection(as('alice'), 'partners')));
  });
  it('member cannot write', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'partners/p1'), { discount: '99%' }));
    await assertFails(setDoc(doc(as('alice'), 'partners/p3'), { name: 'x', hidden: false }));
    await assertFails(setDoc(doc(as('alice'), 'partners/p3'), { name: 'x', discount: '10%', category: 'Food', address: null, url: null, hidden: false, sortOrder: 1 }));
    await assertFails(deleteDoc(doc(as('alice'), 'partners/p1')));
  });
  it('unauthenticated cannot read', async () => {
    await assertFails(getDoc(doc(anon(), 'partners/p1')));
  });
  const partner = (over: Record<string, unknown> = {}) => ({
    name: 'Gym', discount: '5%', category: 'Fitness', address: '1 Main St', url: 'https://gym.ca', hidden: false, sortOrder: 0, ...over,
  });
  it('an exec reads visible ones and writes none', async () => {
    await assertSucceeds(getDoc(doc(as('exec1'), 'partners/p1')));
    await assertFails(getDoc(doc(as('exec1'), 'partners/p2')));
    await assertFails(updateDoc(doc(as('exec1'), 'partners/p1'), { url: 'https://gym.ca' }));
    await assertFails(setDoc(doc(as('exec1'), 'partners/p3'), partner()));
    await assertFails(deleteDoc(doc(as('exec1'), 'partners/p1')));
  });
  it('an owner reads all and writes', async () => {
    const uid = 'owner1';
    await assertSucceeds(getDocs(collection(as(uid), 'partners')));
    await assertSucceeds(updateDoc(doc(as(uid), 'partners/p2'), { hidden: false }));
    await assertSucceeds(setDoc(doc(as(uid), 'partners/p3'), partner()));
    await assertSucceeds(setDoc(doc(as(uid), 'partners/p4'), partner({ address: null, url: null })));
    await assertSucceeds(deleteDoc(doc(as(uid), 'partners/p1')));
  });
  it.each([
    { name: '' }, { name: 5 }, { discount: null }, { category: '' }, { address: 5 }, { url: 'javascript:alert(1)' }, { url: 'gym.ca' },
    { hidden: 'no' }, { sortOrder: '1' }, { extra: 1 },
  ])('denies a partner with %p, new or edited', async (over) => {
    await assertFails(setDoc(doc(as('owner1'), 'partners/p3'), partner(over)));
    await assertFails(updateDoc(doc(as('owner1'), 'partners/p1'), over));
  });
  it('denies a partner with a field missing', async () => {
    await assertFails(setDoc(doc(as('owner1'), 'partners/p3'), { name: 'x', hidden: false }));
  });
});

describe('everything else', () => {
  it('unknown collections are denied', async () => {
    await assertFails(getDoc(doc(as('exec1'), 'secrets/x')));
    await assertFails(setDoc(doc(as('exec1'), 'secrets/x'), { a: 1 }));
  });
});

describe('own profile before it exists', () => {
  it('a signed-in user can getDoc their own nonexistent users doc', async () => {
    const snap = await assertSucceeds(getDoc(doc(as('carol'), 'users/carol')));
    expect(snap.exists()).toBe(false);
  });
  it('but not someone else\'s nonexistent doc', async () => {
    await assertFails(getDoc(doc(as('carol'), 'users/dave')));
  });
});
