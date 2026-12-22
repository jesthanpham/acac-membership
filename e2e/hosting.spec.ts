import firebase from '../firebase.json';
import { expect, signIn, test, DEMO } from './app';

test('pages are served with the security headers from firebase.json', async ({ request }) => {
  const headers = (await request.get('/')).headers();
  const everyPage = firebase.hosting.headers.find((h) => h.source === '**')!.headers;
  for (const { key, value } of everyPage) {
    // e2e/run.mjs adds the emulators' addresses to this one policy; everything else is what gets deployed.
    const served = headers[key.toLowerCase()].replace(/ http:\/\/127\.0\.0\.1:\d+/g, '');
    expect(served, key).toBe(value);
  }
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
});

test('this build talks to the emulators and to nothing else', async ({ phone }) => {
  const hosts = new Set<string>();
  phone.context().on('request', (r) => {
    if (r.url().startsWith('http')) hosts.add(new URL(r.url()).host);
  });
  await signIn(phone, DEMO.member);
  await expect(phone.getByRole('img', { name: 'Member photo' })).toBeVisible();
  // The app itself, Functions, Firestore, Auth and Storage.
  const local = ['127.0.0.1:5002', '127.0.0.1:5001', '127.0.0.1:8080', '127.0.0.1:9099', '127.0.0.1:9199'];
  await expect.poll(() => [...hosts].sort()).toEqual(local.sort());
});
