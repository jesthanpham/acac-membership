import { PROJECT, fileExists, photo, run, seedMember, wipe } from './helpers';

jest.setTimeout(120_000);

const args = (...more: string[]) => ['--project', PROJECT, ...more];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeEach(async () => {
  await wipe();
});
afterAll(async () => {
  await wipe();
});

async function seed() {
  const m = await seedMember({ uid: 'memberA', name: 'Ada Archer', email: 'ada.archer@example.com' });
  await photo('photos/failedSignup/2000.jpg'); // uploaded, then the sign-up failed: no users/ record
  await photo('photos/stray.jpg'); // not photos/<uid>/<file>
  await sleep(2500); // so the files above count as "old" with a tiny minimum age
  return m;
}

describe('orphan-photos.mjs', () => {
  test('a dry run lists only unreferenced files and deletes nothing', async () => {
    const m = await seed();
    const r = run('orphan-photos', args('--min-age-hours', '0.0003'));
    expect(r.code).toBe(0);
    expect(r.out).toContain(m.old);
    expect(r.out).toContain('photos/failedSignup/2000.jpg');
    expect(r.out).toContain('Dry run: nothing was changed');
    expect(r.out).not.toContain('photos/memberA/1000.jpg');
    expect(r.out).not.toContain('photos/memberA/3000.jpg');
    expect(r.out).toContain('never deleted');
    for (const p of [m.approved, m.pending, m.old, 'photos/failedSignup/2000.jpg', 'photos/stray.jpg']) expect(await fileExists(p)).toBe(true);
  });

  test('recent files are skipped by default', async () => {
    await seed();
    await photo('photos/memberA/9000.jpg'); // just uploaded: a sign-up could be about to point at it
    const r = run('orphan-photos', args('--delete'), '0\n');
    expect(r.code).toBe(0);
    expect(r.out).toContain('SKIPPED (newer than 24 h');
    expect(await fileExists('photos/memberA/9000.jpg')).toBe(true);
    expect(await fileExists('photos/failedSignup/2000.jpg')).toBe(true);
  });

  test('--delete removes only old unreferenced files, after the count is typed', async () => {
    const m = await seed();
    await photo('photos/memberA/9000.jpg'); // too new for the minimum age below
    const wrong = run('orphan-photos', args('--min-age-hours', '0.0003', '--delete'), '99\n');
    expect(wrong.code).toBe(2);
    expect(await fileExists(m.old)).toBe(true);

    const r = run('orphan-photos', args('--min-age-hours', '0.0003', '--delete'), '2\n');
    expect(r.code).toBe(0);
    expect(r.out).toContain('Deleted 2 files');
    expect(await fileExists(m.old)).toBe(false);
    expect(await fileExists('photos/failedSignup/2000.jpg')).toBe(false);
    for (const p of [m.approved, m.pending, 'photos/memberA/9000.jpg', 'photos/stray.jpg']) expect(await fileExists(p)).toBe(true);
    // a second run has nothing to do
    expect(run('orphan-photos', args('--min-age-hours', '0.0003', '--delete'), '').code).toBe(0);
  });

  test('bad arguments are refused', async () => {
    expect(run('orphan-photos', []).code).toBe(1);
    expect(run('orphan-photos', args('--min-age-hours', '-1')).code).toBe(1);
    expect(run('orphan-photos', args('--min-age-hours', 'soon')).code).toBe(1);
  });
});
