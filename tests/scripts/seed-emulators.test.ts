import { spawnSync } from 'child_process';
import { resolve } from 'path';
import { membershipYear } from '../../src/domain/membershipYear';
import { auth, bucketNamed, db, run, wipe } from './helpers';

jest.setTimeout(120_000);

const BUCKET = 'demo-other-bucket.appspot.com';

afterAll(async () => {
  await bucketNamed(BUCKET).deleteFiles({ prefix: 'photos/' });
  await wipe();
});

test('the demo photos land in the bucket the app is set to read, and every role is there', async () => {
  await wipe();
  const r = run('seed-emulators', [], '', { EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET: BUCKET });
  expect(r.code).toBe(0);
  const users = (await db.collection('users').get()).docs.map((d: { data: () => Record<string, string | null> }) => d.data());
  expect(users.map((u: { role: string }) => u.role).sort()).toEqual(['exec', 'member', 'member', 'owner']);
  const paths = users.flatMap((u: Record<string, string | null>) => [u.photoPath, u.pendingPhotoPath]).filter(Boolean) as string[];
  expect(paths).toHaveLength(4);
  for (const p of paths) expect((await bucketNamed(BUCKET).file(p).exists())[0]).toBe(true);
  expect((await auth.getUserByEmail('demo.owner@example.com')).uid).toBe('demoowner');
  const numbers = await Promise.all(['demoexec', 'demoowner', 'benzpham', 'danielwong'].map(async (u) => (await db.doc(`users/${u}`).get()).data()?.memberNo));
  expect(numbers).toEqual([1, 2, 142, undefined]);
  expect((await db.doc('counters/members').get()).data()).toEqual({ next: 143, lastUid: 'benzpham' });
  const year = membershipYear(new Date());
  expect((await db.doc(`memberships/${year}_benzpham`).get()).exists).toBe(true);
  expect((await db.doc('importedMembers/alex.lee@example.com').get()).data()?.year).toBe(year);
});

test("the scripts and the app agree on a day's membership year", () => {
  const days = ['2026-09-01T03:59:59Z', '2026-09-01T04:00:00Z', '2027-01-15T12:00:00Z', '2027-09-02T12:00:00Z', '2099-09-02T12:00:00Z'];
  const code = `import { membershipYear } from ${JSON.stringify(resolve(__dirname, '../../scripts/lib/membershipYear.mjs'))};
    console.log(JSON.stringify(${JSON.stringify(days)}.map((d) => membershipYear(new Date(d)))));`;
  const { stdout } = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
  expect(JSON.parse(stdout)).toEqual(days.map((d) => membershipYear(new Date(d))));
});
