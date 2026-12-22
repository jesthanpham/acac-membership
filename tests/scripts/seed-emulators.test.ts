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
});
