/**
 * Fills the LOCAL Firebase emulators with demo data so you can click around the app.
 * Never point this at a real project: it refuses unless the emulator hosts are set.
 *
 * Usage (with `npm run emulators` running):
 *   node scripts/seed-emulators.mjs
 *
 * Demo accounts (emulator only, fake addresses):
 *   member  benz.pham@example.com    (ACTIVE, approved photo)
 *   member  daniel.wong@example.com  (Pending payment, photo waiting)
 *   exec    demo.exec@example.com    (exec, ACTIVE)
 *   owner   demo.owner@example.com   (owner, ACTIVE; can demote execs)
 * Password for all of them: DEMO_PASSWORD below.
 *
 * Photos go to the bucket the app reads: EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET from the environment or your .env,
 * or demo-acac.appspot.com if neither sets it. They still only ever reach the Storage emulator.
 */
import { Buffer } from 'node:buffer';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import sharp from 'sharp';
import { membershipYear } from './lib/membershipYear.mjs';

export const DEMO_PASSWORD = 'acac-demo-7Hq2';

process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= '127.0.0.1:9199';

const BUCKET_KEY = 'EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET';

/** The bucket src/firebase.ts will use, found the way Expo does: the environment first, then its .env files. */
function appBucket() {
  if (process.env[BUCKET_KEY]) return process.env[BUCKET_KEY];
  for (const name of ['.env.development.local', '.env.local', '.env.development', '.env']) {
    let file;
    try {
      file = readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
    } catch {
      continue;
    }
    const value = parseEnv(file)[BUCKET_KEY];
    if (value !== undefined) return value || 'demo-acac.appspot.com';
  }
  return 'demo-acac.appspot.com';
}

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const admin = require('firebase-admin');

admin.initializeApp({ projectId: 'demo-acac', storageBucket: appBucket() });
const auth = admin.auth();
const db = admin.firestore();
const bucket = admin.storage().bucket();
const { Timestamp, FieldValue } = admin.firestore;

const YEAR = membershipYear(new Date());
/** The demo event is in January of that year. */
const EVENT_DAY = `${Number(YEAR.slice(0, 4)) + 1}-01-15`;

async function avatar(initials, colour) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480">
    <rect width="480" height="480" fill="${colour}"/>
    <circle cx="240" cy="190" r="95" fill="#ffffff" opacity="0.9"/>
    <rect x="95" y="300" width="290" height="200" rx="140" fill="#ffffff" opacity="0.9"/>
    <text x="240" y="215" font-family="Helvetica, Arial" font-size="80" font-weight="700"
      text-anchor="middle" fill="${colour}">${initials}</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 70 }).toBuffer();
}

/** A real demo photo from scripts/demo, cropped to the card's portrait shape. */
async function portrait(file) {
  return sharp(new URL(`./demo/${file}`, import.meta.url).pathname).resize(480, 600, { fit: 'cover', position: 'centre' }).jpeg({ quality: 80 }).toBuffer();
}

/** `photo` is a file name in scripts/demo, or [initials, colour] for a drawn placeholder. */
async function uploadPhoto(uid, photo) {
  const path = `photos/${uid}/${Date.now()}.jpg`; // never clashes with the app's 1.jpg, 2.jpg
  await bucket.file(path).save(typeof photo === 'string' ? await portrait(photo) : await avatar(photo[0], photo[1]), {
    contentType: 'image/jpeg',
    metadata: { metadata: { firebaseStorageDownloadTokens: randomUUID() } },
  });
  return path;
}

async function person({ uid, name, email, role, photo, pending, paid, memberNo }) {
  try { await auth.deleteUser(uid); } catch {}
  await auth.createUser({ uid, email, password: DEMO_PASSWORD, emailVerified: true, displayName: name });
  const photoPath = photo ? await uploadPhoto(uid, photo) : null;
  const pendingPhotoPath = pending ? await uploadPhoto(uid, pending) : null;
  await db.doc(`users/${uid}`).set({
    name, searchName: name.toLowerCase(), email, role, photoPath, pendingPhotoPath,
    createdAt: FieldValue.serverTimestamp(), ...(memberNo ? { memberNo } : {}),
  });
  if (paid) {
    await db.doc(`memberships/${YEAR}_${uid}`).set({
      uid, year: YEAR, method: paid, markedBy: 'demoexec', markedByName: 'Demo Exec', paidAt: FieldValue.serverTimestamp(),
      voidedAt: null, voidedBy: null,
    });
  }
}

await person({ uid: 'demoexec', name: 'Demo Exec', email: 'demo.exec@example.com', role: 'exec', photo: ['DE', '#2f6f57'], paid: 'cash', memberNo: 1 });
await person({ uid: 'demoowner', name: 'Demo Owner', email: 'demo.owner@example.com', role: 'owner', photo: ['DO', '#8a5a2b'], paid: 'cash', memberNo: 2 });
// 142 so that screenshots of her card match the design ("0142"). Daniel has not paid, so he has no number.
await person({ uid: 'benzpham', name: 'Benz Pham', email: 'benz.pham@example.com', role: 'member', photo: 'benz-pham.jpg', paid: 'etransfer', memberNo: 142 });
await person({ uid: 'danielwong', name: 'Daniel Wong', email: 'daniel.wong@example.com', role: 'member', pending: ['DW', '#7a5c99'] });
await db.doc('counters/members').set({ next: 143, lastUid: 'benzpham' });

const partners = [
  { name: 'Lotus Tea House', discount: '15% off any drink', category: 'Bubble tea & cafés', address: '123 Bank St', url: 'https://example.com/lotus' },
  { name: 'Golden Bao', discount: 'Free side with any combo', category: 'Restaurants', address: '45 Somerset St W', url: null },
  { name: 'Pho Corner', discount: '10% off dine-in', category: 'Restaurants', address: '780 Bronson Ave', url: 'https://example.com/pho' },
  { name: 'Hanji Stationery', discount: '20% off notebooks', category: 'Shops', address: null, url: null },
];
for (const [i, p] of partners.entries()) {
  await db.doc(`partners/demo-${i}`).set({ ...p, hidden: false, sortOrder: i });
}

await db.doc('events/demo-winter-social').set({
  name: 'Winter Social', date: EVENT_DAY, createdBy: 'demoexec',
});
await db.doc('events/demo-winter-social/counts/nonMembers').set({ count: 7 });
await db.doc('events/demo-winter-social/checkins/demoowner').set({
  uid: 'demoowner', name: 'Demo Owner', scannedAt: Timestamp.fromDate(new Date(`${EVENT_DAY}T23:42:00Z`)), scannedBy: 'demoexec',
});
await db.doc('events/demo-winter-social/checkins/demoexec').set({
  uid: 'demoexec', name: 'Demo Exec', scannedAt: Timestamp.fromDate(new Date(`${EVENT_DAY}T23:30:00Z`)), scannedBy: 'demoexec',
});

await db.doc('importedMembers/alex.lee@example.com').set({
  name: 'Alex Lee', email: 'alex.lee@example.com', year: YEAR, claimedBy: null, importedBy: 'demoexec',
});

console.log('Seeded demo data into the emulators.');
process.exit(0);
