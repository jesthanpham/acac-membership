import { assertFails, assertSucceeds, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { ref, uploadBytes, getBytes, deleteObject } from 'firebase/storage';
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
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users/alice'), memberUser('alice'));
    await setDoc(doc(db, 'users/bob'), memberUser('bob'));
    await setDoc(doc(db, 'users/exec1'), memberUser('exec1', { role: 'exec' }));
    await setDoc(doc(db, 'users/owner1'), memberUser('owner1', { role: 'owner' }));
    await uploadBytes(ref(ctx.storage(), 'photos/alice/seed.jpg'), new Uint8Array([1, 2, 3]), { contentType: 'image/jpeg' });
  });
});

const st = (uid: string) => env.authenticatedContext(uid, { email: `${uid}@example.com` }).storage();
const bytes = (n: number) => new Uint8Array(n);
const jpeg = { contentType: 'image/jpeg' };

describe('photos write', () => {
  it('the member can upload small jpeg', async () => {
    await assertSucceeds(uploadBytes(ref(st('alice'), 'photos/alice/1.jpg'), bytes(1000), jpeg));
  });
  it('the member cannot overwrite an existing object', async () => {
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
    await assertFails(uploadBytes(ref(st('alice'), 'photos/alice/big.jpg'), bytes(2 * 1024 * 1024), jpeg));
  });
  it('denies non-jpeg', async () => {
    await assertFails(uploadBytes(ref(st('alice'), 'photos/alice/1.png'), bytes(1000), { contentType: 'image/png' }));
  });
  it('denies unauthenticated', async () => {
    const s = env.unauthenticatedContext().storage();
    await assertFails(uploadBytes(ref(s, 'photos/alice/1.jpg'), bytes(1000), jpeg));
  });
  it('denies other paths', async () => {
    await assertFails(uploadBytes(ref(st('alice'), 'misc/alice/1.jpg'), bytes(1000), jpeg));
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
  it.each(['exec1', 'owner1'])('%s can delete a member photo', async (uid) => {
    await assertSucceeds(deleteObject(ref(st(uid), 'photos/alice/seed.jpg')));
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
