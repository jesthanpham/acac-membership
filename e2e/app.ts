import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';

// Read from the file because importing the seed script runs it.
const seed = readFileSync(join(__dirname, '../scripts/seed-emulators.mjs'), 'utf8');
const demoPassword = /DEMO_PASSWORD = '([^']+)'/.exec(seed)![1];

export const DEMO = {
  member: 'benz.pham@example.com',
  unpaid: 'daniel.wong@example.com',
  exec: 'demo.exec@example.com',
  owner: 'demo.owner@example.com',
};

type Fixtures = {
  /** Opens the app on another phone: its own browser context, so its own session and storage. */
  newPhone: () => Promise<Page>;
  phone: Page;
};

// When Firestore loses its connection it also tries to load a dot from google.com, only to write in its own log whether
// the internet is up. The policy blocks that, which changes nothing in the app.
const FIRESTORE_PING = 'https://www.google.com/images/cleardot.gif';

/** Every phone is watched: the test fails if a page breaks the Content-Security-Policy or calls anything off this machine. */
export const test = base.extend<Fixtures>({
  newPhone: async ({ browser }, provide) => {
    const contexts: BrowserContext[] = [];
    const blocked: string[] = [];
    const outside: string[] = [];
    await provide(async () => {
      const context = await browser.newContext();
      contexts.push(context);
      context.on('console', (m) => {
        if (/Content Security Policy/i.test(m.text()) && !m.text().includes(FIRESTORE_PING)) blocked.push(m.text());
      });
      context.on('request', (r) => {
        const url = new URL(r.url());
        if (url.protocol.startsWith('http') && url.hostname !== '127.0.0.1' && !r.url().startsWith(FIRESTORE_PING)) outside.push(r.url());
      });
      return context.newPage();
    });
    for (const c of contexts) await c.close();
    expect(blocked, 'blocked by the Content-Security-Policy').toEqual([]);
    expect(outside, 'requests that left this machine').toEqual([]);
  },
  phone: async ({ newPhone }, provide) => provide(await newPhone()),
});
export { expect };

export async function signIn(page: Page, email: string) {
  await page.goto('/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(demoPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(cardStatus(page)).toBeVisible();
}

/** A new member with a name and email nobody else has, joined from the booth link without a photo. */
export async function joinClub(page: Page, first = 'Robin') {
  const id = randomUUID().slice(0, 8);
  const person = { last: `Tam${id}`, name: `${first} Tam${id}`, email: `robin.${id}@example.com` };
  await page.goto('/join');
  await page.getByLabel('Full name').fill(person.name);
  await page.getByLabel('Email', { exact: true }).fill(person.email);
  await page.getByLabel('Password', { exact: true }).fill(randomUUID());
  await page.getByRole('button', { name: 'Join ACAC' }).click();
  await expect(cardStatus(page)).toBeVisible();
  return person;
}

export const cardStatus = (page: Page) => page.getByRole('status', { name: /^Membership status/ });

/** Finds someone by typing in the Members search and opens their page. */
export async function openMember(page: Page, search: string, name: string) {
  await page.goto('/members');
  await page.getByLabel('Search', { exact: true }).fill(search);
  await page.getByRole('button', { name }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

export async function checkInByName(page: Page, name: string) {
  await page.getByRole('button', { name: 'Check in by name' }).click();
  await page.getByLabel('Name or email').fill(name);
  await page.getByRole('button', { name: `Check in ${name}` }).click();
}
