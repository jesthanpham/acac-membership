import { spawnSync } from 'child_process';
import { resolve } from 'path';

// The scripts are run as the owner would run them (a separate node process), against the emulators.
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= '127.0.0.1:9199';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const admin = require(resolve(__dirname, '../../functions/node_modules/firebase-admin'));

export const PROJECT = 'demo-acac';
const app = admin.initializeApp({ projectId: PROJECT, storageBucket: `${PROJECT}.appspot.com` }, 'script-tests');
export const auth = app.auth();
export const db = app.firestore();
export const bucket = app.storage().bucket();
export const bucketNamed = (name: string) => app.storage().bucket(name);
export const { Timestamp } = admin.firestore;

export function run(script: 'delete-member' | 'orphan-photos' | 'seed-emulators', args: string[], input = '', env: Record<string, string> = {}) {
  const r = spawnSync(process.execPath, [resolve(__dirname, `../../scripts/${script}.mjs`), ...args], {
    input,
    encoding: 'utf8',
    env: { ...process.env, ...env },
    timeout: 30_000,
  });
  return { code: r.status, out: `${r.stdout}${r.stderr}`, stdout: r.stdout, stderr: r.stderr };
}

export async function wipe() {
  const base = `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}`;
  await fetch(`${base}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  const [files] = await bucket.getFiles({ prefix: 'photos/' });
  await Promise.all(files.map((f: { delete: () => Promise<unknown> }) => f.delete()));
}

export async function photo(path: string) {
  await bucket.file(path).save(Buffer.from('jpeg-bytes'), { contentType: 'image/jpeg' });
}
export const fileExists = async (path: string) => (await bucket.file(path).exists())[0];
export const docExists = async (path: string) => (await db.doc(path).get()).exists;
export const authExists = async (uid: string) => {
  try {
    await auth.getUser(uid);
    return true;
  } catch {
    return false;
  }
};

export type Seed = { uid: string; name: string; email: string; role?: string; approved?: string; pending?: string };

/** One member: Auth user, users/ record, approved + pending + one old photo file, and a paid-list entry. */
export async function seedMember({ uid, name, email, role = 'member' }: Seed) {
  await auth.createUser({ uid, email, password: 'test-password-1', emailVerified: true });
  const approved = `photos/${uid}/1000.jpg`;
  const pending = `photos/${uid}/3000.jpg`;
  await photo(approved);
  await photo(pending);
  await photo(`photos/${uid}/0500.jpg`); // an earlier photo, no longer referenced
  await db.doc(`photoUploads/${uid}`).set({ count: 3, lastAt: Timestamp.now() });
  await db.doc(`users/${uid}`).set({
    name, searchName: name.toLowerCase(), email, role, photoPath: approved, pendingPhotoPath: pending, createdAt: Timestamp.now(),
  });
  await db.doc(`importedMembers/${email}`).set({ name, email, year: '2026-27', claimedBy: uid, previousYears: { '2025-26': { name, claimedBy: null } } });
  await db.doc(`memberships/2026-27_${uid}`).set({ uid, year: '2026-27', method: 'imported', markedBy: null, paidAt: Timestamp.now() });
  return { approved, pending, old: `photos/${uid}/0500.jpg` };
}

export async function checkin(eventId: string, uid: string, name: string, scannedBy: string) {
  await db.doc(`events/${eventId}`).set({ name: `Event ${eventId}`, date: '2027-01-15', createdBy: scannedBy, nonMemberCount: 0 }, { merge: true });
  await db.doc(`events/${eventId}/checkins/${uid}`).set({ uid, name, scannedAt: Timestamp.now(), scannedBy });
}
