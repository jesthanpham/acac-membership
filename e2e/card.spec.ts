import type { Page } from '@playwright/test';
import { SNAPSHOT_KEY, type CardSnapshot } from '../src/card/cardSnapshot';
import { cardStatus, expect, signIn, test, DEMO } from './app';

const savedCard = (page: Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null') as CardSnapshot | null, SNAPSHOT_KEY);

test('a paid member with an approved photo has an active card that fits the screen, with a live clock', async ({ phone }) => {
  await signIn(phone, DEMO.member);
  await expect(cardStatus(phone)).toHaveAccessibleName('Membership status: Active');
  await expect(phone.getByRole('img', { name: 'Member photo' })).toBeVisible();

  const clock = phone.getByRole('timer');
  const before = await clock.innerText();
  await expect(clock).not.toHaveText(before, { timeout: 2000 });

  const qr = phone.getByRole('img', { name: 'Membership QR code for Benz Pham' });
  for (const part of [phone.getByRole('heading', { name: 'Benz Pham' }), cardStatus(phone), clock, qr]) {
    const box = (await part.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(box.y + box.height).toBeLessThanOrEqual(667);
  }
});

test('the card opens with no connection, but not as active once the saved copy is over a week old', async ({ phone }) => {
  await signIn(phone, DEMO.member);
  await phone.waitForFunction(() => !!navigator.serviceWorker.controller);
  await expect.poll(async () => !!(await savedCard(phone))?.photoDataUrl).toBe(true);

  await phone.context().setOffline(true);
  await phone.reload();
  await expect(cardStatus(phone)).toHaveAccessibleName('Membership status: Active');
  await expect(phone.getByRole('img', { name: 'Member photo' })).toBeVisible();
  await expect(phone.getByText(/^Offline\. Last checked /)).toBeVisible();
  // The worker saved every picture the card uses. One it skipped would be broken here.
  expect(await phone.evaluate(() => [...document.images].filter((i) => !i.naturalWidth).map((i) => i.src))).toEqual([]);

  const card = (await savedCard(phone))!;
  const old: CardSnapshot = { ...card, savedAt: Date.now() - 8 * 24 * 60 * 60_000 };
  await phone.evaluate(([key, value]) => localStorage.setItem(key, value), [SNAPSHOT_KEY, JSON.stringify(old)]);
  await phone.reload();
  await expect(cardStatus(phone)).toHaveAccessibleName('Membership status: Out of date');
  await expect(phone.getByText('Go online to refresh your card')).toBeVisible();
});
