import { spawn, spawnSync } from 'child_process';
import { createServer } from 'http';
import type { AddressInfo } from 'net';
import { resolve } from 'path';
import {
  PROJECT, Timestamp, auth, authExists, bucket, checkin, db, docExists, fileExists, photo, run, seedMember, wipe,
} from './helpers';

jest.setTimeout(120_000);

const A = { uid: 'memberA', name: 'Ada Archer', email: 'ada.archer@example.com' };
const B = { uid: 'memberB', name: 'Ben Bell', email: 'ben.bell@example.com' };
const EXEC = { uid: 'execX', name: 'Xia Exec', email: 'xia.exec@example.com', role: 'exec' };

const base = (who: string, ...more: string[]) => [who, '--project', PROJECT, ...more];

async function seedAll() {
  const a = await seedMember(A);
  const b = await seedMember(B);
  await seedMember(EXEC);
  await checkin('e1', A.uid, A.name, EXEC.uid);
  await checkin('e1', B.uid, B.name, EXEC.uid);
  await checkin('e2', A.uid, A.name, EXEC.uid);
  // A was linked by hand to a paid-list entry under another email; that entry might be someone else's.
  await db.doc('importedMembers/ada.other@example.com').set({ name: 'A. Archer', email: 'ada.other@example.com', year: '2026-27', claimedBy: A.uid });
  return { a, b };
}

/** What is left of one member, across every store the script touches. */
async function remains(m: typeof A, files: string[]) {
  return {
    auth: await authExists(m.uid),
    user: await docExists(`users/${m.uid}`),
    photoCount: await docExists(`photoUploads/${m.uid}`),
    files: (await Promise.all(files.map(fileExists))).filter(Boolean).length,
    checkins: [await docExists(`events/e1/checkins/${m.uid}`), await docExists(`events/e2/checkins/${m.uid}`)].filter(Boolean).length,
    imported: await docExists(`importedMembers/${m.email}`),
    membership: await docExists(`memberships/2026-27_${m.uid}`),
  };
}
const photosOf = (uid: string) => [`photos/${uid}/1000.jpg`, `photos/${uid}/3000.jpg`, `photos/${uid}/0500.jpg`];
const FULL = { auth: true, user: true, photoCount: true, files: 3, checkins: 2, imported: true, membership: true };
const FULL_B = { ...FULL, checkins: 1 }; // B was checked in at one event only

beforeEach(async () => {
  await wipe();
});
afterAll(async () => {
  await wipe();
});

describe('delete-member.mjs', () => {
  test('a dry run lists everything and deletes nothing', async () => {
    await seedAll();
    const r = run('delete-member', base(A.email));
    expect(r.code).toBe(0);
    expect(r.out).toContain('WOULD DELETE');
    expect(r.out).toContain('Dry run: nothing was changed');
    for (const p of photosOf(A.uid)) expect(r.out).toContain(p);
    expect(r.out).toContain('events/e1/checkins/memberA');
    expect(r.out).toContain('events/e2/checkins/memberA');
    expect(r.out).toContain(`importedMembers/${A.email}`);
    expect(r.out).toContain(`memberships/2026-27_${A.uid}`);
    expect(r.out).toContain('Kept on purpose');
    expect(r.out).toContain('importedMembers/ada.other@example.com');
    expect(await remains(A, photosOf(A.uid))).toEqual(FULL);
    expect(await remains(B, photosOf(B.uid))).toEqual(FULL_B);
  });

  test('says that the member number goes and is not reused, and where the uid stays', async () => {
    await seedAll();
    await db.doc(`users/${A.uid}`).update({ memberNo: 142 });
    await db.doc('counters/members').set({ next: 143, lastUid: A.uid });
    const r = run('delete-member', base(A.uid));
    expect(r.out).toContain('member number 142, which is never given out again');
    expect(r.out).toContain('counters/members records this uid as lastUid');
    const other = run('delete-member', base(B.uid)).out;
    expect(other).not.toContain('member number');
    expect(other).not.toContain('counters/members');
  });

  test('--delete with the wrong uid typed, or none, changes nothing', async () => {
    await seedAll();
    expect(run('delete-member', base(A.uid, '--delete'), 'memberB\n').code).toBe(2);
    expect(run('delete-member', base(A.uid, '--delete'), '').code).toBe(2);
    expect(await remains(A, photosOf(A.uid))).toEqual(FULL);
  });

  test('a real run removes everything listed, keeps payments, and leaves another member untouched', async () => {
    await seedAll();
    const r = run('delete-member', base(A.email, '--delete'), `${A.uid}\n`);
    expect(r.code).toBe(0);
    expect(r.out).toContain('Verified');
    expect(await remains(A, photosOf(A.uid))).toEqual({ auth: false, user: false, photoCount: false, files: 0, checkins: 0, imported: false, membership: true });
    expect(await remains(B, photosOf(B.uid))).toEqual(FULL_B);
    // the other-email entry is kept for the owner to look at
    expect(await docExists('importedMembers/ada.other@example.com')).toBe(true);
    // scanning records by the exec are untouched
    expect(await docExists('events/e1')).toBe(true);
  });

  test('running it twice is fine', async () => {
    await seedAll();
    expect(run('delete-member', base(A.uid, '--delete'), `${A.uid}\n`).code).toBe(0);
    const again = run('delete-member', base(A.uid, '--delete'), `${A.uid}\n`);
    expect(again.code).toBe(0);
    expect(again.out).toContain('Nothing left to delete');
    expect(await remains(B, photosOf(B.uid))).toEqual(FULL_B);
  });

  test('a run that stopped half way finishes when run again, by email or by uid', async () => {
    await seedAll();
    // State after a crash between "users record" and "Auth user": only Auth, memberships and the entry remain.
    await auth.updateUser(A.uid, { disabled: true });
    for (const p of photosOf(A.uid)) await bucket.file(p).delete();
    await db.doc(`events/e1/checkins/${A.uid}`).delete();
    await db.doc(`users/${A.uid}`).delete();
    const r = run('delete-member', base(A.email, '--delete'), `${A.uid}\n`);
    expect(r.code).toBe(0);
    expect(r.out).toContain(`importedMembers/${A.email}`); // still found through the Auth email
    expect(await remains(A, photosOf(A.uid))).toEqual({ auth: false, user: false, photoCount: false, files: 0, checkins: 0, imported: false, membership: true });

    // State after a crash right after the photos: Auth and docs remain, by uid this time.
    await seedMember({ uid: 'memberC', name: 'Cy Cole', email: 'cy.cole@example.com' });
    for (const p of photosOf('memberC')) await bucket.file(p).delete();
    expect(run('delete-member', base('memberC', '--delete'), 'memberC\n').code).toBe(0);
    expect(await authExists('memberC')).toBe(false);
    expect(await docExists('users/memberC')).toBe(false);
  });

  test('--delete-memberships also removes the payment records', async () => {
    await seedAll();
    expect(run('delete-member', base(A.uid, '--delete', '--delete-memberships'), `${A.uid}\n`).code).toBe(0);
    expect(await docExists(`memberships/2026-27_${A.uid}`)).toBe(false);
    expect(await docExists(`memberships/2026-27_${B.uid}`)).toBe(true);
  });

  test('an email that matches two accounts is refused', async () => {
    await seedAll();
    // A users/ record under another uid carries the same email as A's Auth account.
    await db.doc('users/ghost').set({ name: 'Ghost', searchName: 'ghost', email: A.email, role: 'member', photoPath: null, pendingPhotoPath: null });
    const r = run('delete-member', base(A.email, '--delete'), 'memberA\n');
    expect(r.code).toBe(2);
    expect(r.out).toContain('more than one account');
    expect(await remains(A, photosOf(A.uid))).toEqual(FULL);
    expect(await docExists('users/ghost')).toBe(true);
  });

  test('an unknown email is refused', async () => {
    expect(run('delete-member', base('nobody@example.com')).code).toBe(1);
  });

  test('an exec needs --allow-exec', async () => {
    await seedAll();
    const dry = run('delete-member', base(EXEC.uid));
    expect(dry.code).toBe(0);
    expect(dry.out).toContain('would refuse unless --allow-exec');
    const refused = run('delete-member', base(EXEC.uid, '--delete'), `${EXEC.uid}\n`);
    expect(refused.code).toBe(2);
    expect(await authExists(EXEC.uid)).toBe(true);
    expect(run('delete-member', base(EXEC.uid, '--delete', '--allow-exec'), `${EXEC.uid}\n`).code).toBe(0);
    expect(await authExists(EXEC.uid)).toBe(false);
    // the check-ins they scanned still say who scanned (an id only) and the members' own copies stay
    expect((await db.doc(`events/e1/checkins/${B.uid}`).get()).data()?.scannedBy).toBe(EXEC.uid);
    expect(await remains(B, photosOf(B.uid))).toEqual(FULL_B);
  });

  test("deleting an exec takes their name off the payments they recorded, and nobody else's", async () => {
    await seedAll();
    const paid = (uid: string) => db.doc(`memberships/2026-27_${uid}`);
    const undone = { method: 'cash', markedBy: EXEC.uid, markedByName: EXEC.name, voidedBy: 'execY', voidedAt: Timestamp.now(), paidAt: Timestamp.now() };
    await paid(A.uid).update({ method: 'cash', markedBy: EXEC.uid, markedByName: EXEC.name });
    await paid(B.uid).update({ method: 'cash', markedBy: 'execY', markedByName: 'Yan Exec', voidedBy: null, previous: [undone] });
    await db.doc('memberships/2026-27_memberD').set({ uid: 'memberD', year: '2026-27', method: 'cash', markedBy: 'execY', markedByName: 'Yan Exec', voidedBy: EXEC.uid });
    await db.doc(`importedMembers/${B.email}`).update({ importedBy: EXEC.uid });

    const dry = run('delete-member', base(EXEC.uid));
    expect(dry.out).toContain('their name (markedByName) on 2 payments they recorded');
    expect(dry.out).toContain('2 memberships record this uid as markedBy');
    expect(dry.out).toContain('1 memberships record this uid as voidedBy (an id only)');
    expect(dry.out).toContain('1 imported-list entries record this uid as importedBy (an id only)');
    expect((await paid(A.uid).get()).data()?.markedByName).toBe(EXEC.name);

    const r = run('delete-member', base(EXEC.uid, '--delete', '--allow-exec'), `${EXEC.uid}\n`);
    expect(r.out).toContain('Verified');
    expect((await paid(A.uid).get()).data()).toMatchObject({ method: 'cash', markedBy: EXEC.uid, markedByName: null });
    expect((await paid(B.uid).get()).data()).toMatchObject({ markedByName: 'Yan Exec', previous: [{ ...undone, markedByName: null }] });
    expect((await db.collection('memberships').get()).docs.some((d: { data: () => object }) => JSON.stringify(d.data()).includes(EXEC.name))).toBe(false);
  });

  test('the project must be named, and a demo project needs the emulators', async () => {
    expect(run('delete-member', [A.uid]).code).toBe(1);
    expect(run('delete-member', [A.uid, '--project', 'Not A Project']).code).toBe(1);
    const noEmu = spawnSync(process.execPath, [resolve(__dirname, '../../scripts/delete-member.mjs'), A.uid, '--project', PROJECT], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH } as unknown as NodeJS.ProcessEnv,
    });
    expect(noEmu.status).toBe(2);
    expect(noEmu.stderr).toContain('only exists in the emulators');
  });

  test('a long listing piped to another program arrives whole, ending with the dry-run line', async () => {
    await seedAll();
    // About 120 KB of output, more than a pipe holds, so an exit that does not wait for stdout cuts it short.
    const names = Array.from({ length: 120 }, (_, i) => `photos/${A.uid}/${'x'.repeat(900)}${i}.jpg`);
    await Promise.all(names.map(photo));
    // stdout alone: a library warning on stderr must not decide whether the listing is complete.
    const { stdout } = run('delete-member', base(A.uid));
    expect(stdout.length).toBeGreaterThan(100_000);
    expect(names.filter((n) => !stdout.includes(n))).toEqual([]);
    expect(stdout.trimEnd().endsWith('Add --delete to delete.')).toBe(true);
  });

  test('on the emulators it never asks for a Google Cloud metadata server', async () => {
    await seedAll();
    const asked: string[] = [];
    const server = createServer((req, res) => {
      asked.push(req.url ?? '');
      res.writeHead(400).end();
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    try {
      // Not spawnSync: this process has to answer the script's request.
      const child = spawn(process.execPath, [resolve(__dirname, '../../scripts/delete-member.mjs'), ...base(A.uid)], {
        env: { ...process.env, GCE_METADATA_HOST: `127.0.0.1:${(server.address() as AddressInfo).port}` },
      });
      let stderr = '';
      child.stderr.on('data', (d) => (stderr += d));
      child.stdout.resume();
      const code = await new Promise((done) => child.on('close', done));
      expect({ code, stderr, asked }).toEqual({ code: 0, stderr: '', asked: [] });
    } finally {
      server.close();
    }
  });

  test('a paid-list entry claimed by another account is kept, even with the same email', async () => {
    await seedAll();
    await db.doc(`importedMembers/${A.email}`).update({ claimedBy: 'someoneElse' });
    const r = run('delete-member', base(A.uid, '--delete'), `${A.uid}\n`);
    expect(r.code).toBe(0);
    expect(r.out).toContain('claimed by another account, someoneElse');
    expect(await docExists(`importedMembers/${A.email}`)).toBe(true);
    expect(await docExists(`users/${A.uid}`)).toBe(false);
  });

  test('an unclaimed paid-list entry with the member\'s email is deleted', async () => {
    await seedAll();
    await db.doc(`importedMembers/${A.email}`).update({ claimedBy: null });
    expect(run('delete-member', base(A.uid, '--delete'), `${A.uid}\n`).code).toBe(0);
    expect(await docExists(`importedMembers/${A.email}`)).toBe(false);
  });

  test("an unclaimed paid-list entry is kept when the account never confirmed that email: it may be someone else's proof of payment", async () => {
    await seedAll();
    await db.doc(`importedMembers/${A.email}`).update({ claimedBy: null });
    await auth.updateUser(A.uid, { emailVerified: false });
    const r = run('delete-member', base(A.uid, '--delete'), `${A.uid}\n`);
    expect(r.code).toBe(0);
    expect(r.out).toContain('never confirmed that email');
    expect(await docExists(`importedMembers/${A.email}`)).toBe(true);
    expect(await docExists(`users/${A.uid}`)).toBe(false);
  });

  test('a check-in left behind by a deleted event is removed too', async () => {
    await seedAll();
    await db.doc('events/e2').delete();
    const r = run('delete-member', base(A.uid, '--delete'), `${A.uid}\n`);
    expect(r.code).toBe(0);
    expect(r.out).toContain(`events/e2/checkins/${A.uid}`);
    expect(await docExists(`events/e2/checkins/${A.uid}`)).toBe(false);
  });

  test('their undone check-ins are listed and deleted, and ids on other people\'s are kept', async () => {
    await seedAll();
    const entry = (uid: string, name: string, scannedBy: string, undoneBy: string) =>
      db.doc(`events/e1/undoneCheckins/${uid}_1`).set({ uid, name, scannedAt: Timestamp.now(), scannedBy, undoneBy, undoneAt: Timestamp.now() });
    await entry(A.uid, A.name, EXEC.uid, EXEC.uid);
    await entry(B.uid, B.name, A.uid, 'execY');
    await entry('memberD', 'Dee', 'execY', A.uid);
    // and one left behind by a deleted event
    await db.doc(`events/gone/undoneCheckins/${A.uid}_2`).set({ uid: A.uid, name: A.name, undoneBy: EXEC.uid });

    const dry = run('delete-member', base(A.uid));
    expect(dry.out).toContain(`events/e1/undoneCheckins/${A.uid}_1  (undone check-in, name copy "${A.name}", event "Event e1")`);
    expect(dry.out).toContain(`events/gone/undoneCheckins/${A.uid}_2`);
    expect(dry.out).toContain('2 undone check-ins of other members record this uid as scannedBy or undoneBy (an id only)');
    expect(await docExists(`events/e1/undoneCheckins/${A.uid}_1`)).toBe(true);

    const r = run('delete-member', base(A.uid, '--delete'), `${A.uid}\n`);
    expect(r.code).toBe(0);
    expect(r.out).toContain('2 undone check-in entries');
    expect(await docExists(`events/e1/undoneCheckins/${A.uid}_1`)).toBe(false);
    expect(await docExists(`events/gone/undoneCheckins/${A.uid}_2`)).toBe(false);
    expect(await docExists(`events/e1/undoneCheckins/${B.uid}_1`)).toBe(true);
    expect(await docExists('events/e1/undoneCheckins/memberD_1')).toBe(true);
  });

  test('an undone check-in alone is still something to delete', async () => {
    await db.doc('events/e1/undoneCheckins/memberZ_1').set({ uid: 'memberZ', name: 'Zed' });
    expect(run('delete-member', base('memberZ', '--delete'), 'memberZ\n').code).toBe(0);
    expect(await docExists('events/e1/undoneCheckins/memberZ_1')).toBe(false);
  });

  test('an owner needs --allow-exec too', async () => {
    await seedMember({ uid: 'ownerX', name: 'Ola Owner', email: 'ola@example.com', role: 'owner' });
    expect(run('delete-member', base('ownerX', '--delete'), 'ownerX\n').code).toBe(2);
    expect(await authExists('ownerX')).toBe(true);
  });

  test('a path-like uid is refused', async () => {
    expect(run('delete-member', base('../users')).code).toBe(1);
  });

  test('a photo in a similarly named folder is not touched', async () => {
    await seedAll();
    await photo('photos/memberAB/1.jpg');
    run('delete-member', base(A.uid, '--delete'), `${A.uid}\n`);
    expect(await fileExists('photos/memberAB/1.jpg')).toBe(true);
  });
});
