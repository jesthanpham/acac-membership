/**
 * Fills the LOCAL Firebase emulators with demo data so you can click around the app.
 * Never point this at a real project: it refuses unless the emulator hosts are set.
 *
 * Usage (with `npm run emulators` running):
 *   NODE_PATH=functions/node_modules node scripts/seed-emulators.mjs
 *
 * Demo accounts (emulator only, fake addresses):
 *   member  mei.chen@cmail.carleton.ca     (ACTIVE, approved photo)
 *   member  daniel.wong@cmail.carleton.ca  (Pending payment, photo waiting)
 *   exec    demo.exec@cmail.carleton.ca    (exec, ACTIVE)
 * Password for all three: DEMO_PASSWORD below.
 */
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

export const DEMO_PASSWORD = 'acac-demo-7Hq2';

process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= '127.0.0.1:9199';

const require = createRequire(import.meta.url);
const admin = require('firebase-admin');

admin.initializeApp({ projectId: 'demo-acac', storageBucket: 'demo-acac.appspot.com' });
const auth = admin.auth();
const db = admin.firestore();
const bucket = admin.storage().bucket();
const { Timestamp, FieldValue } = admin.firestore;

const YEAR = '2026-27';

async function avatar(initials, colour) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480">
    <rect width="480" height="480" fill="${colour}"/>
    <circle cx="240" cy="190" r="95" fill="#ffffff" opacity="0.9"/>
    <rect x="95" y="300" width="290" height="200" rx="140" fill="#ffffff" opacity="0.9"/>
    <text x="240" y="215" font-family="Helvetica, Arial" font-size="80" font-weight="700"
      text-anchor="middle" fill="${colour}">${initials}</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 70 }).toBuffer();
}

async function uploadPhoto(uid, initials, colour) {
  const path = `photos/${uid}/${Date.now()}.jpg`;
  await bucket.file(path).save(await avatar(initials, colour), {
    contentType: 'image/jpeg',
    metadata: { metadata: { firebaseStorageDownloadTokens: randomUUID() } },
  });
  return path;
}

async function person({ uid, name, email, role, photo, pending, paid }) {
  try { await auth.deleteUser(uid); } catch {}
  await auth.createUser({ uid, email, password: DEMO_PASSWORD, emailVerified: true, displayName: name });
  const photoPath = photo ? await uploadPhoto(uid, photo[0], photo[1]) : null;
  const pendingPhotoPath = pending ? await uploadPhoto(uid, pending[0], pending[1]) : null;
  await db.doc(`users/${uid}`).set({
    name, searchName: name.toLowerCase(), email, role, photoPath, pendingPhotoPath,
    createdAt: FieldValue.serverTimestamp(),
  });
  if (paid) {
    await db.doc(`memberships/${YEAR}_${uid}`).set({
      uid, year: YEAR, method: paid, markedBy: 'demoexec', paidAt: FieldValue.serverTimestamp(),
    });
  }
}

await person({ uid: 'demoexec', name: 'Demo Exec', email: 'demo.exec@cmail.carleton.ca', role: 'exec', photo: ['DE', '#2f6f57'], paid: 'cash' });
await person({ uid: 'meichen', name: 'Mei Chen', email: 'mei.chen@cmail.carleton.ca', role: 'member', photo: ['MC', '#3f8f74'], paid: 'etransfer' });
await person({ uid: 'danielwong', name: 'Daniel Wong', email: 'daniel.wong@cmail.carleton.ca', role: 'member', pending: ['DW', '#7a5c99'] });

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
  name: 'Winter Social', date: '2027-01-15', createdBy: 'demoexec', nonMemberCount: 7,
});
await db.doc('events/demo-winter-social/checkins/meichen').set({
  uid: 'meichen', name: 'Mei Chen', scannedAt: Timestamp.fromDate(new Date('2027-01-15T23:42:00Z')), scannedBy: 'demoexec',
});
await db.doc('events/demo-winter-social/checkins/demoexec').set({
  uid: 'demoexec', name: 'Demo Exec', scannedAt: Timestamp.fromDate(new Date('2027-01-15T23:30:00Z')), scannedBy: 'demoexec',
});

await db.doc('importedMembers/alex.lee@cmail.carleton.ca').set({
  name: 'Alex Lee', email: 'alex.lee@cmail.carleton.ca', year: YEAR, claimedBy: null,
});

console.log('Seeded demo data into the emulators.');
process.exit(0);
