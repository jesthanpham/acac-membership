/**
 * Finds selfies in Storage that no users/ record points at (a failed sign-up, or an old photo that was replaced).
 * The OWNER runs this by hand; it is not deployed or bundled. See docs/DATA.md.
 *
 * DRY RUN BY DEFAULT: it lists them and changes nothing.
 *
 *   node scripts/orphan-photos.mjs --project <id> [options]
 *
 *   --project <id>          required. demo-acac for the emulators; the real project id for live data.
 *   --bucket <name>         Storage bucket (default <id>.firebasestorage.app, or <id>.appspot.com for demo-).
 *   --min-age-hours <n>    files newer than this are never touched, so a sign-up in progress is safe (default 24).
 *   --delete                delete the listed files, after you type how many at the prompt.
 *
 * "Referenced" means a users/ record has the path as photoPath or pendingPhotoPath. Paths that are not
 * photos/<uid>/<file> are listed and never deleted. Each file is checked against its owner's record again
 * just before it is deleted.
 */
import { Refusal, ask, connect, parseArguments, run } from './lib/admin.mjs';

const USAGE = 'Usage: node scripts/orphan-photos.mjs --project <id> [--min-age-hours <n>] [--delete] [--bucket <name>]';

async function main() {
  const { values, positionals } = parseArguments({
    options: {
      project: { type: 'string' },
      bucket: { type: 'string' },
      'min-age-hours': { type: 'string', default: '24' },
      delete: { type: 'boolean', default: false },
    },
  }, USAGE);
  if (positionals.length) throw new Refusal(USAGE, 1);
  const minAgeHours = Number(values['min-age-hours']);
  if (!Number.isFinite(minAgeHours) || minAgeHours < 0) throw new Refusal('--min-age-hours must be a number, 0 or more.', 1);
  const { db, bucket, project, live } = connect(values.project, values.bucket);

  const referenced = new Set();
  const haveUser = new Set();
  for (const d of (await db.collection('users').get()).docs) {
    haveUser.add(d.id);
    for (const p of [d.data().photoPath, d.data().pendingPhotoPath]) if (typeof p === 'string') referenced.add(p);
  }

  const [files] = await bucket.getFiles({ prefix: 'photos/' });
  const now = Date.now();
  const orphans = [];
  const tooNew = [];
  const unexpected = [];
  let kept = 0;
  for (const f of files) {
    const m = /^photos\/([^/]+)\/([^/]+)$/.exec(f.name);
    if (!m) {
      unexpected.push(f.name);
      continue;
    }
    if (referenced.has(f.name)) {
      kept++;
      continue;
    }
    const ageHours = (now - new Date(f.metadata.timeCreated).getTime()) / 3_600_000;
    const row = { name: f.name, uid: m[1], size: Number(f.metadata.size ?? 0), ageHours, hasUser: haveUser.has(m[1]) };
    (ageHours < minAgeHours ? tooNew : orphans).push(row);
  }

  const line = (r) => `  ${r.name}  (${r.size} bytes, ${r.ageHours.toFixed(1)} h old, ${r.hasUser ? 'member still has a users/ record' : 'no users/ record'})`;
  console.log(`Project: ${project} (${live ? 'LIVE' : 'emulator'}); ${files.length} files under photos/, ${kept} in use.`);
  console.log(`\n${values.delete ? 'DELETE' : 'WOULD DELETE'}: ${orphans.length} unreferenced files older than ${minAgeHours} h`);
  orphans.forEach((r) => console.log(line(r)));
  console.log(`\nSKIPPED (newer than ${minAgeHours} h, might be a sign-up in progress): ${tooNew.length}`);
  tooNew.forEach((r) => console.log(line(r)));
  if (unexpected.length) {
    console.log(`\nSKIPPED (not photos/<uid>/<file>, never deleted): ${unexpected.length}`);
    unexpected.forEach((n) => console.log(`  ${n}`));
  }

  if (!values.delete) {
    console.log('\nDry run: nothing was changed. Add --delete to delete.');
    return 0;
  }
  if (!orphans.length) return 0;
  const typed = await ask(`\nType ${orphans.length} to delete these ${orphans.length} files: `);
  if (typed !== String(orphans.length)) {
    console.log('Not confirmed. Nothing was changed.');
    return 2;
  }
  let deleted = 0;
  let spared = 0;
  for (const r of orphans) {
    // The member may have submitted this photo since the list was made.
    const snap = await db.doc(`users/${r.uid}`).get();
    if (snap.exists && [snap.data().photoPath, snap.data().pendingPhotoPath].includes(r.name)) {
      spared++;
      continue;
    }
    await bucket.file(r.name).delete({ ignoreNotFound: true });
    deleted++;
  }
  console.log(`\nDeleted ${deleted} files${spared ? `; ${spared} became referenced meanwhile and were left` : ''}.`);
  return 0;
}

run(main);
