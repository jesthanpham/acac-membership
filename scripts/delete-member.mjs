/**
 * Deletes one member's personal data. The OWNER runs this by hand; it is not deployed or bundled.
 * Every store it touches is described in docs/DATA.md.
 *
 * DRY RUN BY DEFAULT: with no --delete it prints what it would delete and what it would keep, and changes nothing.
 *
 *   node scripts/delete-member.mjs <uid-or-email> --project <id> [options]
 *
 *   --project <id>             required. demo-acac for the emulators; the real project id for live data.
 *   --bucket <name>            Storage bucket (default <id>.firebasestorage.app, or <id>.appspot.com for demo-).
 *   --delete                   really delete, after you type the member's uid at the prompt.
 *   --allow-exec               needed to delete an exec or owner. They are the only people who can run the club's tools.
 *   --delete-memberships       also delete the member's memberships/ (payment) records. Kept by default.
 *
 * A live project needs Application Default Credentials: `gcloud auth application-default login` with an Owner account.
 *
 * Order (safe to run again after a crash; every step skips what is already gone):
 *   1 sign-in disabled and sessions revoked   2 photo files   3 check-in and undone check-in name copies   4 imported-list entry
 *   5 the member's name on payments they recorded as an exec   6 users/{uid} and photoUploads/{uid}
 *   7 memberships (only with --delete-memberships)   8 the Auth user, last.
 * The Auth user goes last so a half-finished run can still find the member by email or uid and be run again.
 */
import { Refusal, ask, connect, normalizeEmail, parseArguments, run } from './lib/admin.mjs';

const USAGE = 'Usage: node scripts/delete-member.mjs <uid-or-email> --project <id> [--delete] [--allow-exec] [--delete-memberships] [--bucket <name>]';
const UID_RE = /^[A-Za-z0-9_-]{1,128}$/;

const EXEC_ROLES = ['exec', 'owner'];
const isExecRole = (role) => EXEC_ROLES.includes(role);
const notFound = (e) => e?.code === 'auth/user-not-found';

/** Turn the argument into exactly one uid, or refuse. */
async function resolveUid(ctx, arg) {
  const { auth, db } = ctx;
  if (!arg.includes('@')) {
    if (!UID_RE.test(arg)) throw new Refusal(`"${arg}" is not a valid uid.`, 1);
    return arg;
  }
  const email = normalizeEmail(arg);
  const found = new Map(); // uid -> where it was found
  try {
    found.set((await auth.getUserByEmail(email)).uid, 'Auth');
  } catch (e) {
    if (!notFound(e)) throw e;
  }
  for (const d of (await db.collection('users').where('email', '==', email).limit(10).get()).docs) {
    found.set(d.id, [found.get(d.id), 'users'].filter(Boolean).join(' + '));
  }
  if (found.size === 0) throw new Refusal(`No member with the email ${email} in Auth or users/. If a run was cut short, use the uid.`, 1);
  if (found.size > 1) {
    const lines = [...found].map(([uid, where]) => `  ${uid} (${where})`).join('\n');
    throw new Refusal(`${email} matches more than one account. Nothing done. Pick one and pass its uid:\n${lines}`);
  }
  return [...found.keys()][0];
}

/** A payment, or an undone one it replaced, that this person recorded and that still has their name on it. */
const isNamed = (p, uid) => p.markedBy === uid && (p.markedByName ?? null) !== null;

/** The payment's fields without that name. The ids stay. */
function withoutName(payment, uid) {
  const out = {};
  if (isNamed(payment, uid)) out.markedByName = null;
  if (payment.previous?.some((p) => isNamed(p, uid))) {
    out.previous = payment.previous.map((p) => (isNamed(p, uid) ? { ...p, markedByName: null } : p));
  }
  return out;
}

/** Everything that exists for this uid right now. Reads only. */
async function buildPlan(ctx, uid) {
  const { auth, db, bucket } = ctx;
  let authUser = null;
  try {
    authUser = await auth.getUser(uid);
  } catch (e) {
    if (!notFound(e)) throw e;
  }
  const userSnap = await db.doc(`users/${uid}`).get();
  const user = userSnap.exists ? userSnap.data() : null;
  const emails = [...new Set([user?.email, authUser?.email].map(normalizeEmail).filter(Boolean))];

  // Every file in the member's folder, whether or not the user doc points at it (old photos, failed sign-ups).
  const [files] = await bucket.getFiles({ prefix: `photos/${uid}/` });
  const current = new Set([user?.photoPath, user?.pendingPhotoPath].filter((p) => typeof p === 'string'));
  const photos = files.map((f) => ({
    name: f.name,
    size: Number(f.metadata.size ?? 0),
    use: f.name === user?.photoPath ? 'approved photo' : f.name === user?.pendingPhotoPath ? 'pending photo' : 'not referenced (old or orphaned)',
  }));
  const photoCount = (await db.doc(`photoUploads/${uid}`).get()).exists;
  const strayPhotos = [...current].filter((p) => !p.startsWith(`photos/${uid}/`));

  // Every check-in at once: the name copy (doc id = uid) and the ones this person scanned as an exec. Filtering here
  // rather than in the query avoids needing a collection-group index. It also finds check-ins of a deleted event.
  const events = new Map((await db.collection('events').get()).docs.map((d) => [d.id, d.data()]));
  const eventsCreated = [...events.values()].filter((e) => e.createdBy === uid).length;
  const checkins = [];
  let scannedOthers = 0;
  for (const c of (await db.collectionGroup('checkins').get()).docs) {
    const d = c.data();
    const eventId = c.ref.parent.parent?.id ?? '';
    if (c.id === uid || d.uid === uid) checkins.push({ path: c.ref.path, event: events.get(eventId)?.name ?? eventId, name: d.name });
    else if (d.scannedBy === uid) scannedOthers++;
  }

  // Undone check-ins keep the name too. By the uid field, since a uid can hold the _ that the ID is joined with.
  const undone = [];
  let undoneOthers = 0;
  for (const u of (await db.collectionGroup('undoneCheckins').get()).docs) {
    const d = u.data();
    const eventId = u.ref.parent.parent?.id ?? '';
    if (d.uid === uid) undone.push({ path: u.ref.path, event: events.get(eventId)?.name ?? eventId, name: d.name });
    else if (d.scannedBy === uid || d.undoneBy === uid) undoneOthers++;
  }

  // importedMembers is small (the paid list), so read it all and match in memory.
  const imports = [];
  const reviewImports = [];
  let imported = 0;
  for (const d of (await db.collection('importedMembers').get()).docs) {
    const data = d.data();
    if (data.importedBy === uid) imported++;
    const mine = emails.includes(normalizeEmail(d.id)) || emails.includes(normalizeEmail(data.email));
    if (mine && data.claimedBy != null && data.claimedBy !== uid) {
      reviewImports.push({ id: d.id, why: `has the member's email but was claimed by another account, ${data.claimedBy}` });
    } else if (mine && data.claimedBy == null && authUser?.emailVerified !== true) {
      // Anyone can sign up with someone else's email. Until it is confirmed, the entry is that person's proof of payment.
      reviewImports.push({ id: d.id, why: "has the member's email, but this account never confirmed that email or claimed the entry" });
    } else if (mine) {
      imports.push({ id: d.id, why: 'its email is the member\'s; holds name and email' });
    } else if (data.claimedBy === uid) {
      reviewImports.push({ id: d.id, why: 'linked to this member by hand under a different email' });
    } else if (Object.values(data.previousYears ?? {}).some((p) => p?.claimedBy === uid)) {
      reviewImports.push({ id: d.id, why: 'was linked to this member in an earlier year' });
    }
  }

  // All of them, since the undone payments kept inside a newer one can't be queried.
  const memberships = [];
  const named = [];
  let markedOthers = 0;
  let voidedOthers = 0;
  for (const d of (await db.collection('memberships').get()).docs) {
    const data = d.data();
    if (data.uid === uid) memberships.push({ id: d.id, year: data.year, method: data.method });
    const payments = [data, ...(data.previous ?? [])];
    if (payments.some((p) => isNamed(p, uid))) named.push(d.id);
    if (payments.some((p) => p.markedBy === uid)) markedOthers++;
    if (payments.some((p) => p.voidedBy === uid)) voidedOthers++;
  }

  const lastNumbered = (await db.doc('counters/members').get()).data()?.lastUid === uid;
  const execs = isExecRole(user?.role) ? (await db.collection('users').where('role', 'in', EXEC_ROLES).get()).size : 0;
  return { uid, authUser, user, emails, photos, photoCount, strayPhotos, checkins, undone, undoneOthers, imports, reviewImports, imported, memberships, named, markedOthers, voidedOthers, scannedOthers, eventsCreated, lastNumbered, execs };
}

function printPlan(plan, { deleting, deleteMemberships, project, live }) {
  const w = deleting ? 'DELETE' : 'WOULD DELETE';
  const k = deleting ? 'KEEP' : 'WOULD KEEP';
  const out = [];
  out.push(`Project: ${project} (${live ? 'LIVE' : 'emulator'})`);
  out.push(`Member:  uid ${plan.uid}${plan.user ? `, "${plan.user.name}", role ${plan.user.role}` : ', no users/ record'}${plan.emails.length ? `, ${plan.emails.join(' / ')}` : ''}`);
  out.push('');
  out.push(`${w}:`);
  const none = [];
  if (plan.authUser) out.push(`  Auth user ${plan.uid} (email and password hash); sign-in is disabled first`);
  else none.push('Auth user');
  if (plan.user) out.push(`  users/${plan.uid}  (name, searchName, email, photo paths${plan.user.memberNo ? `, member number ${plan.user.memberNo}, which is never given out again` : ''})`);
  else none.push('users/ record');
  for (const p of plan.photos) out.push(`  ${p.name}  (${p.size} bytes; ${p.use})`);
  if (!plan.photos.length) none.push('photo files');
  if (plan.photoCount) out.push(`  photoUploads/${plan.uid}  (how many photos they sent, and when the last one was)`);
  for (const c of plan.checkins) out.push(`  ${c.path}  (name copy "${c.name}", event "${c.event}")`);
  if (!plan.checkins.length) none.push('check-in name copies');
  for (const u of plan.undone) out.push(`  ${u.path}  (undone check-in, name copy "${u.name}", event "${u.event}")`);
  for (const i of plan.imports) out.push(`  importedMembers/${i.id}  (${i.why})`);
  if (!plan.imports.length) none.push('imported-list entry');
  if (deleteMemberships) for (const m of plan.memberships) out.push(`  memberships/${m.id}  (${m.method}, ${m.year}; --delete-memberships)`);
  if (plan.named.length) out.push(`  their name (markedByName) on ${plan.named.length} payments they recorded; the payments stay`);
  if (none.length) out.push(`  (nothing to delete for: ${none.join(', ')})`);
  out.push('');
  out.push(`${k}:`);
  if (!deleteMemberships) {
    for (const m of plan.memberships) out.push(`  memberships/${m.id}  (payment record: ${m.method}, ${m.year}). Kept on purpose: what to keep is the owner's decision. Add --delete-memberships to remove.`);
    if (!plan.memberships.length) out.push('  memberships: none for this member');
  }
  for (const i of plan.reviewImports) out.push(`  importedMembers/${i.id}  (${i.why}; check by hand, it may be another person's entry)`);
  for (const p of plan.strayPhotos) out.push(`  ${p}  (named by users/ but outside this member's photo folder; check by hand)`);
  if (plan.markedOthers) out.push(`  ${plan.markedOthers} memberships record this uid as markedBy (an id only${plan.named.length ? ', once the name above is cleared' : ''})`);
  if (plan.voidedOthers) out.push(`  ${plan.voidedOthers} memberships record this uid as voidedBy (an id only)`);
  if (plan.imported) out.push(`  ${plan.imported} imported-list entries record this uid as importedBy (an id only)`);
  if (plan.lastNumbered) out.push('  counters/members records this uid as lastUid (an id only), until the next member number is given');
  if (plan.eventsCreated) out.push(`  ${plan.eventsCreated} events record this uid as createdBy (an id only)`);
  if (plan.scannedOthers) out.push(`  ${plan.scannedOthers} check-ins of other members record this uid as scannedBy (an id only)`);
  if (plan.undoneOthers) out.push(`  ${plan.undoneOthers} undone check-ins of other members record this uid as scannedBy or undoneBy (an id only)`);
  out.push('  Not reachable from here: backups, Google log retention, and copies on the member\'s own devices (see docs/DATA.md).');
  console.log(out.join('\n'));
}

async function main() {
  const { values, positionals } = parseArguments({
    options: {
      project: { type: 'string' },
      bucket: { type: 'string' },
      delete: { type: 'boolean', default: false },
      'allow-exec': { type: 'boolean', default: false },
      'delete-memberships': { type: 'boolean', default: false },
    },
  }, USAGE);
  if (positionals.length !== 1) throw new Refusal(USAGE, 1);
  const ctx = connect(values.project, values.bucket);
  const uid = await resolveUid(ctx, positionals[0].trim());
  const plan = await buildPlan(ctx, uid);
  const show = { deleting: values.delete, deleteMemberships: values['delete-memberships'], project: ctx.project, live: ctx.live };
  printPlan(plan, show);

  const nothing = !plan.authUser && !plan.user && !plan.photos.length && !plan.photoCount && !plan.checkins.length && !plan.undone.length && !plan.imports.length
    && !plan.named.length && !(show.deleteMemberships && plan.memberships.length);
  if (nothing) {
    console.log('\nNothing left to delete for this member (already deleted?).');
    return 0;
  }
  const isExec = isExecRole(plan.user?.role);
  if (isExec) {
    console.log(`\nThis member is an ${plan.user.role} (${plan.execs} execs and owners in total). Deleting one removes their access to the club's tools.`);
    if (!values['allow-exec']) {
      console.log(values.delete ? 'Refusing: add --allow-exec to delete an exec or owner.' : 'A real run would refuse unless --allow-exec is given.');
      if (values.delete) return 2;
    }
  }
  if (!values.delete) {
    console.log('\nDry run: nothing was changed. Add --delete to delete.');
    return 0;
  }

  const typed = await ask(`\nType the member's uid (${uid}) to delete everything listed under DELETE: `);
  if (typed !== uid) {
    console.log('Not confirmed. Nothing was changed.');
    return 2;
  }

  const { auth, db, bucket } = ctx;
  const step = (s) => console.log(`  done: ${s}`);
  if (plan.authUser) {
    await auth.updateUser(uid, { disabled: true });
    await auth.revokeRefreshTokens(uid);
    step('sign-in disabled, sessions revoked');
  }
  for (const p of plan.photos) await bucket.file(p.name).delete({ ignoreNotFound: true });
  step(`${plan.photos.length} photo files`);
  for (const c of plan.checkins) await db.doc(c.path).delete();
  step(`${plan.checkins.length} check-in name copies`);
  for (const u of plan.undone) await db.doc(u.path).delete();
  step(`${plan.undone.length} undone check-in entries`);
  for (const i of plan.imports) await db.doc(`importedMembers/${i.id}`).delete();
  step(`${plan.imports.length} imported-list entries`);
  for (const id of plan.named) {
    const ref = db.doc(`memberships/${id}`);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const change = withoutName(snap.data() ?? {}, uid);
      if (Object.keys(change).length) tx.update(ref, change);
    });
  }
  step(`name cleared on ${plan.named.length} payments they recorded`);
  await db.doc(`users/${uid}`).delete();
  step('users record');
  if (plan.photoCount) {
    await db.doc(`photoUploads/${uid}`).delete();
    step('photo count');
  }
  if (show.deleteMemberships) {
    for (const m of plan.memberships) await db.doc(`memberships/${m.id}`).delete();
    step(`${plan.memberships.length} membership records`);
  }
  if (plan.authUser) {
    try {
      await auth.deleteUser(uid);
    } catch (e) {
      if (!notFound(e)) throw e;
    }
    step('Auth user');
  }

  // Look again, so "done" is something that was checked.
  const after = await buildPlan(ctx, uid);
  const left = [
    after.authUser && 'Auth user',
    after.user && 'users record',
    ...after.photos.map((p) => p.name),
    after.photoCount && `photoUploads/${uid}`,
    ...after.checkins.map((c) => c.path),
    ...after.undone.map((u) => u.path),
    ...after.imports.map((i) => `importedMembers/${i.id}`),
    ...after.named.map((id) => `their name on memberships/${id}`),
    ...(show.deleteMemberships ? after.memberships.map((m) => `memberships/${m.id}`) : []),
  ].filter(Boolean);
  if (left.length) {
    console.log(`\nSomething is still there: ${left.join(', ')}. Run the same command again.`);
    return 3;
  }
  console.log('\nVerified: everything listed under DELETE is gone. Running this again is harmless.');
  return 0;
}

run(main);
