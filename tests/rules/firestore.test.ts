import { assertFails, assertSucceeds, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { serverTimestamp, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where } from 'firebase/firestore';
import { makeEnv, memberUser } from './helpers';

let env: RulesTestEnvironment;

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
    await setDoc(doc(db, 'memberships/2026-27_alice'), {
      uid: 'alice', year: '2026-27', method: 'cash', markedBy: 'exec1', paidAt: new Date(),
    });
    await setDoc(doc(db, 'memberships/2026-27_bob'), {
      uid: 'bob', year: '2026-27', method: 'cash', markedBy: 'exec1', paidAt: new Date(),
    });
    await setDoc(doc(db, 'importedMembers/a@b.com'), { name: 'A', email: 'a@b.com', year: '2026-27', claimedBy: null });
    await setDoc(doc(db, 'events/e1'), { name: 'Night', date: '2026-10-01', createdBy: 'exec1', nonMemberCount: 0 });
    await setDoc(doc(db, 'events/e1/checkins/alice'), { uid: 'alice', name: 'alice', scannedAt: new Date(), scannedBy: 'exec1' });
    await setDoc(doc(db, 'partners/p1'), { name: 'Cafe', discount: '10%', category: 'food', address: null, url: null, hidden: false, sortOrder: 1 });
    await setDoc(doc(db, 'partners/p2'), { name: 'Secret', discount: '5%', category: 'food', address: null, url: null, hidden: true, sortOrder: 2 });
  });
});

const as = (uid: string) => env.authenticatedContext(uid, { email: `${uid}@example.com` }).firestore();
const anon = () => env.unauthenticatedContext().firestore();

const newUser = (extra: Record<string, unknown> = {}) => ({
  name: 'Carol', searchName: 'carol', email: 'carol@example.com', role: 'member',
  photoPath: null, pendingPhotoPath: null, createdAt: serverTimestamp(), ...extra,
});

describe('users create', () => {
  it('allows a member to create their own valid doc', async () => {
    await assertSucceeds(setDoc(doc(as('carol'), 'users/carol'), newUser()));
  });
  it('denies role exec', async () => {
    await assertFails(setDoc(doc(as('carol'), 'users/carol'), newUser({ role: 'exec' })));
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
  it('exec can change another user role and approve their pending photo', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'users/bob'), { pendingPhotoPath: 'photos/bob/1.jpg' });
    });
    await assertSucceeds(updateDoc(doc(as('exec1'), 'users/alice'), { role: 'exec' }));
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
    it('allows clearing photoPath to null', async () => {
      await seed({ photoPath: 'photos/bob/1.jpg' });
      await assertSucceeds(updateDoc(doc(as('exec1'), 'users/bob'), { photoPath: null }));
    });
    it('allows other edits that leave photoPath unchanged', async () => {
      await seed({ photoPath: 'photos/bob/1.jpg', pendingPhotoPath: 'photos/bob/2.jpg' });
      await assertSucceeds(updateDoc(doc(as('exec1'), 'users/bob'), { role: 'exec' }));
      await assertSucceeds(updateDoc(doc(as('exec1'), 'users/bob'), { name: 'Robert', searchName: 'robert' }));
    });
  });
  it('exec can demote another exec', async () => {
    await assertSucceeds(updateDoc(doc(as('exec1'), 'users/exec2'), { role: 'member' }));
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
  // Rules' lower() only lowercases ASCII, unlike JS toLowerCase(), so searchName is deliberately not
  // required to equal name.lower(). These names must always be accepted with the client's searchName.
  it.each(['José Álvarez', 'Ørsted', 'İstanbul', 'Straße', 'ÇAĞLAR Ünal', 'Łukasz', 'ΣΊΣΥΦΟΣ', '李明'])(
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
  it('denies an exec giving another member a non-string name', async () => {
    await assertFails(updateDoc(doc(as('exec1'), 'users/bob'), { name: null }));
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
    uid, year: '2026-27', method: 'cash', markedBy: 'exec1', paidAt: serverTimestamp(), ...over,
  });
  it('member cannot create own membership', async () => {
    await assertFails(setDoc(doc(as('carol'), 'memberships/2026-27_carol'), m('carol', { markedBy: 'carol' })));
  });
  it('member cannot update or delete membership', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'memberships/2026-27_alice'), { method: 'etransfer' }));
    await assertFails(deleteDoc(doc(as('alice'), 'memberships/2026-27_alice')));
  });
  it('exec can create cash and etransfer', async () => {
    await assertSucceeds(setDoc(doc(as('exec1'), 'memberships/2026-27_carol'), m('carol')));
    await assertSucceeds(setDoc(doc(as('exec1'), 'memberships/2026-27_dave'), m('dave', { method: 'etransfer' })));
  });
  it('exec can create imported when markedBy is their own uid', async () => {
    await assertSucceeds(setDoc(doc(as('exec1'), 'memberships/2026-27_carol'), m('carol', { method: 'imported' })));
  });
  it('exec cannot create imported with null or another exec as markedBy', async () => {
    await assertFails(setDoc(doc(as('exec1'), 'memberships/2026-27_carol'), m('carol', { method: 'imported', markedBy: null })));
    await assertFails(setDoc(doc(as('exec1'), 'memberships/2026-27_carol'), m('carol', { method: 'imported', markedBy: 'exec2' })));
  });
  it('member cannot create an imported membership', async () => {
    await assertFails(setDoc(doc(as('carol'), 'memberships/2026-27_carol'), m('carol', { method: 'imported', markedBy: 'carol' })));
  });
  it('exec must set markedBy to own uid', async () => {
    await assertFails(setDoc(doc(as('exec1'), 'memberships/2026-27_carol'), m('carol', { markedBy: 'exec2' })));
  });
  it('doc id must equal year_uid', async () => {
    await assertFails(setDoc(doc(as('exec1'), 'memberships/2026-27_wrong'), m('carol')));
  });
  it('exec can create a membership for the next year pair, including the century wrap', async () => {
    await assertSucceeds(setDoc(doc(as('exec1'), 'memberships/2027-28_carol'), m('carol', { year: '2027-28' })));
    await assertSucceeds(setDoc(doc(as('exec1'), 'memberships/2099-00_carol'), m('carol', { year: '2099-00' })));
  });
  it.each(['2026-28', '2026-26', '26-27', '2026-2027', '2026', 'abcd-ef', '2026-27 ', ''])(
    'denies the invalid year %p',
    async (year) => {
      await assertFails(setDoc(doc(as('exec1'), `memberships/${year}_carol`), m('carol', { year })));
    },
  );
  it('denies a non-string year or uid', async () => {
    await assertFails(setDoc(doc(as('exec1'), 'memberships/2026-27_carol'), m('carol', { year: 2026 })));
    await assertFails(setDoc(doc(as('exec1'), 'memberships/2026-27_carol'), m('carol', { uid: 42 })));
  });
  it('denies extra or missing fields', async () => {
    await assertFails(setDoc(doc(as('exec1'), 'memberships/2026-27_carol'), m('carol', { extra: true })));
    await assertFails(setDoc(doc(as('exec1'), 'memberships/2026-27_carol'), m('carol', { note: 'free' })));
    const { paidAt: _p, ...noPaidAt } = m('carol');
    await assertFails(setDoc(doc(as('exec1'), 'memberships/2026-27_carol'), noPaidAt));
    const { markedBy: _b, ...noMarkedBy } = m('carol');
    await assertFails(setDoc(doc(as('exec1'), 'memberships/2026-27_carol'), noMarkedBy));
  });
  it('denies a paidAt that is not the server time', async () => {
    await assertFails(setDoc(doc(as('exec1'), 'memberships/2026-27_carol'), m('carol', { paidAt: new Date('2020-01-01') })));
  });
  it('denies a uid that does not match the doc id', async () => {
    await assertFails(setDoc(doc(as('exec1'), 'memberships/2026-27_carol'), m('dave')));
  });
  it('exec cannot update or delete memberships', async () => {
    await assertFails(updateDoc(doc(as('exec1'), 'memberships/2026-27_alice'), { method: 'etransfer' }));
    await assertFails(deleteDoc(doc(as('exec1'), 'memberships/2026-27_alice')));
  });
  it('member reads own membership only', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'memberships/2026-27_alice')));
    await assertFails(getDoc(doc(as('alice'), 'memberships/2026-27_bob')));
    await assertSucceeds(getDocs(query(collection(as('alice'), 'memberships'), where('uid', '==', 'alice'))));
    await assertFails(getDocs(collection(as('alice'), 'memberships')));
  });
  it('exec reads all', async () => {
    await assertSucceeds(getDocs(collection(as('exec1'), 'memberships')));
  });
});

describe('importedMembers', () => {
  it('exec read and write', async () => {
    await assertSucceeds(getDoc(doc(as('exec1'), 'importedMembers/a@b.com')));
    await assertSucceeds(setDoc(doc(as('exec1'), 'importedMembers/c@d.com'), { name: 'C', email: 'c@d.com', year: '2026-27', claimedBy: null }));
  });
  it('member denied', async () => {
    await assertFails(getDoc(doc(as('alice'), 'importedMembers/a@b.com')));
    await assertFails(setDoc(doc(as('alice'), 'importedMembers/c@d.com'), { name: 'C' }));
    await assertFails(updateDoc(doc(as('alice'), 'importedMembers/a@b.com'), { claimedBy: 'alice' }));
  });
});

describe('events and checkins', () => {
  it('exec read and write', async () => {
    const db = as('exec1');
    await assertSucceeds(getDoc(doc(db, 'events/e1')));
    await assertSucceeds(updateDoc(doc(db, 'events/e1'), { nonMemberCount: 3 }));
    await assertSucceeds(getDoc(doc(db, 'events/e1/checkins/alice')));
    await assertSucceeds(setDoc(doc(db, 'events/e1/checkins/bob'), { uid: 'bob', name: 'bob', scannedAt: new Date(), scannedBy: 'exec1' }));
  });
  it('member cannot read or write events or attendance', async () => {
    const db = as('alice');
    await assertFails(getDoc(doc(db, 'events/e1')));
    await assertFails(getDoc(doc(db, 'events/e1/checkins/alice')));
    await assertFails(getDocs(collection(db, 'events/e1/checkins')));
    await assertFails(setDoc(doc(db, 'events/e1/checkins/alice'), { uid: 'alice' }));
    await assertFails(updateDoc(doc(db, 'events/e1'), { nonMemberCount: 3 }));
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
  });
  it('unauthenticated cannot read', async () => {
    await assertFails(getDoc(doc(anon(), 'partners/p1')));
  });
  it('exec reads all and writes', async () => {
    await assertSucceeds(getDocs(collection(as('exec1'), 'partners')));
    await assertSucceeds(updateDoc(doc(as('exec1'), 'partners/p2'), { hidden: false }));
    await assertSucceeds(setDoc(doc(as('exec1'), 'partners/p3'), { name: 'x', hidden: false }));
    await assertSucceeds(deleteDoc(doc(as('exec1'), 'partners/p1')));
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
