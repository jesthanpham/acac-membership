import { assertFails, assertSucceeds, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore';
import { ref, uploadBytes, getBytes, deleteObject, listAll, type StorageReference } from 'firebase/storage';
import { makeEnv, memberUser } from './helpers';

// Run the app's own upload against the rules, signed in as whoever __as says.
jest.mock('expo-image-manipulator', () => ({}));
jest.mock('@/firebase', () => ({
  get db() {
    return (global as any).__as.firestore();
  },
  get storage() {
    return (global as any).__as.storage();
  },
  functions: {},
}));
import { PHOTO_LIMIT, uploadPhoto } from '../../src/data/photos';

let env: RulesTestEnvironment;

/** env.clearStorage() only deletes files outside folders, and every photo is in one. */
const clearFolder = async (folder: StorageReference): Promise<void> => {
  const { items, prefixes } = await listAll(folder);
  await Promise.all([...items.map((f) => deleteObject(f)), ...prefixes.map(clearFolder)]);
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
    await clearFolder(ref(ctx.storage()));
    const db = ctx.firestore();
    await setDoc(doc(db, 'users/alice'), memberUser('alice'));
    await setDoc(doc(db, 'users/bob'), memberUser('bob'));
    await setDoc(doc(db, 'users/exec1'), memberUser('exec1', { role: 'exec' }));
    await setDoc(doc(db, 'users/owner1'), memberUser('owner1', { role: 'owner' }));
    // Alice is about to upload 1.jpg, and nobody else has counted a photo.
    await setDoc(doc(db, 'photoUploads/alice'), { count: 1, lastAt: Timestamp.now() });
    await uploadBytes(ref(ctx.storage(), 'photos/alice/seed.jpg'), new Uint8Array([1, 2, 3]), { contentType: 'image/jpeg' });
  });
});

const st = (uid: string) => env.authenticatedContext(uid, { email: `${uid}@example.com` }).storage();
const bytes = (n: number) => new Uint8Array(n);
const jpeg = { contentType: 'image/jpeg' };

const setCount = (uid: string, count: number, hoursAgo = 0) =>
  env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), `photoUploads/${uid}`), { count, lastAt: Timestamp.fromMillis(Date.now() - hoursAgo * 3_600_000) });
  });

describe('photos write', () => {
  it('the member can upload small jpeg', async () => {
    await assertSucceeds(uploadBytes(ref(st('alice'), 'photos/alice/1.jpg'), bytes(1000), jpeg));
  });
  it('the member cannot overwrite an existing object', async () => {
    await assertSucceeds(uploadBytes(ref(st('alice'), 'photos/alice/1.jpg'), bytes(1000), jpeg));
    await assertFails(uploadBytes(ref(st('alice'), 'photos/alice/1.jpg'), bytes(1000), jpeg));
    await assertFails(uploadBytes(ref(st('alice'), 'photos/alice/seed.jpg'), bytes(1000), jpeg));
  });
  it('the member cannot delete an existing object', async () => {
    await assertFails(deleteObject(ref(st('alice'), 'photos/alice/seed.jpg')));
  });
  it("cannot write another user's path", async () => {
    await assertFails(uploadBytes(ref(st('alice'), 'photos/bob/1.jpg'), bytes(1000), jpeg));
  });
  it('exec cannot write to member path either', async () => {
    await assertFails(uploadBytes(ref(st('exec1'), 'photos/alice/1.jpg'), bytes(1000), jpeg));
  });
  it('denies 2 MB or larger', async () => {
    await assertFails(uploadBytes(ref(st('alice'), 'photos/alice/1.jpg'), bytes(2 * 1024 * 1024), jpeg));
  });
  it('denies non-jpeg', async () => {
    await assertFails(uploadBytes(ref(st('alice'), 'photos/alice/1.jpg'), bytes(1000), { contentType: 'image/png' }));
  });
  it('denies unauthenticated', async () => {
    const s = env.unauthenticatedContext().storage();
    await assertFails(uploadBytes(ref(s, 'photos/alice/1.jpg'), bytes(1000), jpeg));
  });
  it('denies other paths', async () => {
    await assertFails(uploadBytes(ref(st('alice'), 'misc/alice/1.jpg'), bytes(1000), jpeg));
  });
});

describe('photo limit', () => {
  const app = (uid: string) => {
    (global as any).__as = env.authenticatedContext(uid, { email: `${uid}@example.com` });
  };
  const photo = new Blob([bytes(1000)], { type: 'image/jpeg' });

  it('only takes the photo that was just counted', async () => {
    await setCount('alice', 3);
    for (const name of ['1', '2', '4', '03', '3.0', 'new', String(Date.now())]) {
      await assertFails(uploadBytes(ref(st('alice'), `photos/alice/${name}.jpg`), bytes(1000), jpeg));
    }
    await assertSucceeds(uploadBytes(ref(st('alice'), 'photos/alice/3.jpg'), bytes(1000), jpeg));
  });
  it('takes nothing from someone who has not counted one', async () => {
    await assertFails(uploadBytes(ref(st('bob'), 'photos/bob/1.jpg'), bytes(1000), jpeg));
  });
  it('the app sends a first photo before there is a profile, then more', async () => {
    app('newbie');
    expect(await uploadPhoto('newbie', photo)).toBe('photos/newbie/1.jpg');
    expect(await uploadPhoto('newbie', photo)).toBe('photos/newbie/2.jpg');
  });
  it('the app stops at the limit with its own error, and can send one again a day later', async () => {
    app('alice');
    await setCount('alice', PHOTO_LIMIT - 1);
    expect(await uploadPhoto('alice', photo)).toBe(`photos/alice/${PHOTO_LIMIT}.jpg`);
    await expect(uploadPhoto('alice', photo)).rejects.toMatchObject({ code: 'app/photo-limit' });
    await setCount('alice', PHOTO_LIMIT, 23);
    await expect(uploadPhoto('alice', photo)).rejects.toMatchObject({ code: 'app/photo-limit' });
    await setCount('alice', PHOTO_LIMIT, 25);
    expect(await uploadPhoto('alice', photo)).toBe(`photos/alice/${PHOTO_LIMIT + 1}.jpg`);
    await expect(uploadPhoto('alice', photo)).rejects.toMatchObject({ code: 'app/photo-limit' });
  });
  it('the count cannot be skipped, lowered, backdated, deleted or changed for someone else', async () => {
    const at = (uid: string) => doc(env.authenticatedContext(uid).firestore(), 'photoUploads/alice');
    const now = serverTimestamp();
    for (const data of [
      { count: 0, lastAt: now }, { count: 1, lastAt: now }, { count: 3, lastAt: now }, { count: -5, lastAt: now },
      { count: '2', lastAt: now }, { count: 2, lastAt: new Date('2026-01-01') }, { count: 2 }, { count: 2, lastAt: now, extra: 1 },
    ]) await assertFails(setDoc(at('alice'), data));
    await assertFails(deleteDoc(at('alice')));
    for (const uid of ['bob', 'exec1', 'owner1']) await assertFails(setDoc(at(uid), { count: 2, lastAt: now }));
    await assertFails(getDoc(at('bob')));
    await assertSucceeds(setDoc(at('alice'), { count: 2, lastAt: now }));
    const bobs = doc(env.authenticatedContext('bob').firestore(), 'photoUploads/bob');
    for (const count of [-100, 0, 2]) await assertFails(setDoc(bobs, { count, lastAt: now }));
  });
});

describe('photos read', () => {
  it('the member reads', async () => {
    await assertSucceeds(getBytes(ref(st('alice'), 'photos/alice/seed.jpg')));
  });
  it('exec and owner read', async () => {
    await assertSucceeds(getBytes(ref(st('exec1'), 'photos/alice/seed.jpg')));
    await assertSucceeds(getBytes(ref(st('owner1'), 'photos/alice/seed.jpg')));
  });
  it('other member denied', async () => {
    await assertFails(getBytes(ref(st('bob'), 'photos/alice/seed.jpg')));
  });
  it('unauthenticated denied', async () => {
    await assertFails(getBytes(ref(env.unauthenticatedContext().storage(), 'photos/alice/seed.jpg')));
  });
});

describe('photos delete', () => {
  const onCard = (photoPath: string | null) =>
    env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'users/alice'), { photoPath }, { merge: true }));
  it.each(['exec1', 'owner1'])('%s can delete a photo that is not on the card', async (uid) => {
    await onCard('photos/alice/2.jpg');
    await assertSucceeds(deleteObject(ref(st(uid), 'photos/alice/seed.jpg')));
  });
  it('the approved photo can only be deleted by an owner', async () => {
    await onCard('photos/alice/seed.jpg');
    await assertFails(deleteObject(ref(st('exec1'), 'photos/alice/seed.jpg')));
    await assertSucceeds(deleteObject(ref(st('owner1'), 'photos/alice/seed.jpg')));
  });
  it('other members and signed-out visitors cannot', async () => {
    await assertFails(deleteObject(ref(st('bob'), 'photos/alice/seed.jpg')));
    await assertFails(deleteObject(ref(env.unauthenticatedContext().storage(), 'photos/alice/seed.jpg')));
  });
  it('an exec still cannot replace a member photo', async () => {
    await assertFails(uploadBytes(ref(st('exec1'), 'photos/alice/seed.jpg'), bytes(1000), jpeg));
  });
  it('an exec cannot delete outside photos/', async () => {
    await assertFails(deleteObject(ref(st('exec1'), 'misc/x.jpg')));
  });
});
