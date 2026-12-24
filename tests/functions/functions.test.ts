import { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteApp, initializeApp, FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { membershipYear as appYear } from '../../src/domain/membershipYear';
import { membershipYear as fnYear } from '../../functions/src/membershipYear';
import { makeEnv, PROJECT_ID } from '../rules/helpers';

jest.setTimeout(30000);

let env: RulesTestEnvironment;
const apps: FirebaseApp[] = [];
let n = 0;

beforeAll(async () => {
  env = await makeEnv();
});
afterAll(async () => {
  await env.cleanup();
});
beforeEach(async () => {
  await env.clearFirestore();
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT_ID}/accounts`, { method: 'DELETE' });
});
afterEach(async () => {
  await Promise.all(apps.splice(0).map(deleteApp));
});

type Claim = { claimed: boolean; reason?: string };

async function signUp(email: string, verified: boolean) {
  const app = initializeApp({ apiKey: 'demo-key', projectId: PROJECT_ID }, `t${n++}`);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const fns = getFunctions(app, 'northamerica-northeast2');
  connectFunctionsEmulator(fns, '127.0.0.1', 5001);
  const cred = await createUserWithEmailAndPassword(auth, email, 'password123');
  if (verified) {
    const r = await fetch(
      `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:update?key=demo-key`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer owner' },
        body: JSON.stringify({ localId: cred.user.uid, emailVerified: true }),
      },
    );
    expect(r.ok).toBe(true);
    await cred.user.getIdToken(true);
  }
  return { uid: cred.user.uid, fns, app };
}

const claim = async (fns: ReturnType<typeof getFunctions>) =>
  (await httpsCallable<void, Claim>(fns, 'claimImportedMembership')()).data;

async function seed(email: string, extra: Record<string, unknown> = {}) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx
      .firestore()
      .doc(`importedMembers/${email}`)
      .set({ name: 'Imp', email, year: membershipYear(), claimedBy: null, ...extra });
  });
}
const membershipYear = () => fnYear(new Date());

async function membership(uid: string) {
  let data: Record<string, unknown> | undefined;
  await env.withSecurityRulesDisabled(async (ctx) => {
    const s = await ctx.firestore().doc(`memberships/${membershipYear()}_${uid}`).get();
    data = s.exists ? (s.data() as Record<string, unknown>) : undefined;
  });
  return data;
}

async function readDoc(path: string) {
  let data: Record<string, unknown> | undefined;
  await env.withSecurityRulesDisabled(async (ctx) => {
    data = (await ctx.firestore().doc(path).get()).data() as Record<string, unknown> | undefined;
  });
  return data;
}
async function writeDoc(path: string, data: Record<string, unknown>) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().doc(path).set(data);
  });
}
const payment = (uid: string, over: Record<string, unknown> = {}) => ({
  uid, year: membershipYear(), method: 'cash', markedBy: 'exec1', markedByName: 'Xia', paidAt: new Date(), voidedAt: null, voidedBy: null, ...over,
});

describe('getServerTime', () => {
  it('returns now within 5 seconds of the local clock', async () => {
    const { fns } = await signUp('a@example.com', false);
    const res = await httpsCallable<void, { now: number }>(fns, 'getServerTime')();
    expect(Math.abs(res.data.now - Date.now())).toBeLessThan(5000);
  });
});

describe('claimImportedMembership', () => {
  it('rejects unauthenticated callers', async () => {
    const app = initializeApp({ apiKey: 'demo-key', projectId: PROJECT_ID }, `t${n++}`);
    apps.push(app);
    const fns = getFunctions(app, 'northamerica-northeast2');
    connectFunctionsEmulator(fns, '127.0.0.1', 5001);
    await expect(claim(fns)).rejects.toMatchObject({ code: 'functions/unauthenticated' });
  });

  it('refuses an unverified caller and writes nothing', async () => {
    await seed('a@example.com');
    const { fns, uid } = await signUp('a@example.com', false);
    expect(await claim(fns)).toEqual({ claimed: false, reason: 'not-verified' });
    expect(await membership(uid)).toBeUndefined();
  });

  it('refuses a verified caller who is not on the list', async () => {
    const { fns, uid } = await signUp('nobody@example.com', true);
    expect(await claim(fns)).toEqual({ claimed: false, reason: 'not-on-list' });
    expect(await membership(uid)).toBeUndefined();
  });

  it('refuses when the list entry is from another year', async () => {
    await seed('a@example.com', { year: '2000-01' });
    const { fns } = await signUp('a@example.com', true);
    expect(await claim(fns)).toEqual({ claimed: false, reason: 'not-on-list' });
  });

  it('claims for a verified caller on the list, case-insensitively', async () => {
    await seed('a@example.com');
    const { fns, uid } = await signUp('A@Example.com', true);
    expect(await claim(fns)).toEqual({ claimed: true });
    const m = await membership(uid);
    expect(m).toMatchObject({ uid, year: membershipYear(), method: 'imported', markedBy: null });
    expect(m?.paidAt).toBeDefined();
    await env.withSecurityRulesDisabled(async (ctx) => {
      const s = await ctx.firestore().doc('importedMembers/a@example.com').get();
      expect(s.data()?.claimedBy).toBe(uid);
    });
  });

  it('gives a first-time member the next number, once', async () => {
    await writeDoc('counters/members', { next: 142, lastUid: 'x' });
    await seed('a@example.com');
    const { fns, uid } = await signUp('a@example.com', true);
    await writeDoc(`users/${uid}`, { name: 'Ann', role: 'member' });
    expect(await claim(fns)).toEqual({ claimed: true });
    expect(await claim(fns)).toEqual({ claimed: true });
    expect(await readDoc(`users/${uid}`)).toEqual({ name: 'Ann', role: 'member', memberNo: 142 });
    expect(await readDoc('counters/members')).toEqual({ next: 143, lastUid: uid });
  });

  it('starts at 1, keeps a number they already have, and gives none when not on the list', async () => {
    const a = await signUp('a@example.com', true);
    await writeDoc(`users/${a.uid}`, { name: 'Ann' });
    expect(await claim(a.fns)).toEqual({ claimed: false, reason: 'not-on-list' });
    expect(await readDoc(`users/${a.uid}`)).toEqual({ name: 'Ann' });
    await seed('a@example.com');
    await claim(a.fns);
    expect(await readDoc(`users/${a.uid}`)).toEqual({ name: 'Ann', memberNo: 1 });
    await seed('b@example.com');
    const b = await signUp('b@example.com', true);
    await writeDoc(`users/${b.uid}`, { name: 'Bo', memberNo: 77 });
    await claim(b.fns);
    expect(await readDoc(`users/${b.uid}`)).toEqual({ name: 'Bo', memberNo: 77 });
    expect(await readDoc('counters/members')).toEqual({ next: 2, lastUid: a.uid });
  });

  it('is idempotent for the same user', async () => {
    await seed('a@example.com');
    const { fns } = await signUp('a@example.com', true);
    expect(await claim(fns)).toEqual({ claimed: true });
    expect(await claim(fns)).toEqual({ claimed: true });
  });

  it('gives a second account with the same email already-claimed', async () => {
    // Auth allows one account per email, so the entry was claimed by an account that no longer exists.
    await seed('a@example.com', { claimedBy: 'earlier-uid' });
    const second = await signUp('a@example.com', true);
    expect(await claim(second.fns)).toEqual({ claimed: false, reason: 'already-claimed' });
    expect(await membership(second.uid)).toBeUndefined();
  });
});

describe('claimImportedMembership and who gets the entry', () => {
  it('records the exec who imported the list as the one who marked it', async () => {
    await writeDoc('users/exec1', { name: 'Xia Exec', role: 'exec' });
    await seed('a@example.com', { importedBy: 'exec1' });
    const { fns, uid } = await signUp('a@example.com', true);
    expect(await claim(fns)).toEqual({ claimed: true });
    expect(await membership(uid)).toMatchObject({ markedBy: 'exec1', markedByName: 'Xia Exec', voidedAt: null, voidedBy: null });
  });

  it('two accounts racing for one entry: exactly one gets it', async () => {
    await seed('a@example.com');
    // A deleted account's token works until it expires, so two accounts can hold tokens for the same email.
    const first = await signUp('a@example.com', true);
    await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:delete?key=demo-key', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer owner' },
      body: JSON.stringify({ localId: first.uid }),
    });
    const second = await signUp('a@example.com', true);
    expect(second.uid).not.toBe(first.uid);
    const results = await Promise.all([claim(first.fns), claim(second.fns)]);
    expect(results).toEqual(expect.arrayContaining([{ claimed: true }, { claimed: false, reason: 'already-claimed' }]));
    const [winner, loser] = results[0].claimed ? [first, second] : [second, first];
    expect(await membership(winner.uid)).toBeDefined();
    expect(await membership(loser.uid)).toBeUndefined();
    expect((await readDoc('importedMembers/a@example.com'))?.claimedBy).toBe(winner.uid);
  });

  it('a member who already paid still marks the entry claimed, and their payment is unchanged', async () => {
    await seed('a@example.com');
    const { fns, uid } = await signUp('a@example.com', true);
    await writeDoc(`memberships/${membershipYear()}_${uid}`, payment(uid));
    const before = await membership(uid);
    expect(await claim(fns)).toEqual({ claimed: true });
    expect((await readDoc('importedMembers/a@example.com'))?.claimedBy).toBe(uid);
    expect(await membership(uid)).toEqual(before);
  });

  it("a member who already paid does not take over someone else's entry or an old year's", async () => {
    const { fns, uid } = await signUp('a@example.com', true);
    await writeDoc(`memberships/${membershipYear()}_${uid}`, payment(uid));
    await seed('a@example.com', { claimedBy: 'other' });
    expect(await claim(fns)).toEqual({ claimed: true });
    expect((await readDoc('importedMembers/a@example.com'))?.claimedBy).toBe('other');
    await seed('a@example.com', { year: '2000-01' });
    expect(await claim(fns)).toEqual({ claimed: true });
    expect((await readDoc('importedMembers/a@example.com'))?.claimedBy).toBeNull();
  });

  it('an undone payment stays undone when the member already used the entry', async () => {
    await seed('a@example.com');
    const { fns, uid } = await signUp('a@example.com', true);
    expect(await claim(fns)).toEqual({ claimed: true });
    await writeDoc(`memberships/${membershipYear()}_${uid}`, payment(uid, { voidedAt: new Date(), voidedBy: 'exec1' }));
    expect(await claim(fns)).toEqual({ claimed: false, reason: 'already-claimed' });
    expect((await membership(uid))?.voidedBy).toBe('exec1');
  });

  it.each(['cash', 'imported'])('an undone %s payment stays undone while their entry on the list is free', async (method) => {
    await seed('a@example.com');
    const { fns, uid } = await signUp('a@example.com', true);
    await writeDoc(`memberships/${membershipYear()}_${uid}`, payment(uid, { method, voidedAt: new Date(), voidedBy: 'exec1' }));
    const before = await membership(uid);
    expect(await claim(fns)).toEqual({ claimed: false, reason: 'already-claimed' });
    expect(await membership(uid)).toEqual(before);
    expect((await readDoc('importedMembers/a@example.com'))?.claimedBy).toBeNull(); // free for an exec to match
  });
});

describe('membershipYear parity', () => {
  it.each([
    ['2026-09-01T04:00:00Z', '2026-27'],
    ['2026-09-01T03:59:59Z', '2025-26'],
    ['2027-01-15T12:00:00Z', '2026-27'],
    ['2099-08-31T12:00:00Z', '2098-99'],
    ['2099-09-01T12:00:00Z', '2099-00'],
  ])('%s -> %s in both implementations', (iso, expected) => {
    expect(appYear(new Date(iso))).toBe(expected);
    expect(fnYear(new Date(iso))).toBe(expected);
  });
});
