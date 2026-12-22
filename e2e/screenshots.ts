import { join } from 'node:path';
import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { cardStatus, checkInByName, expect, signIn, test, DEMO } from './app';

const image = (page: Page, name: string) => page.getByRole('img', { name });

async function save(page: Page, name: string) {
  const png = await page.screenshot();
  await sharp(png).png({ palette: true, quality: 90, effort: 10 }).toFile(join(__dirname, `../docs/screenshots/${name}.png`));
}

test('welcome', async ({ phone }) => {
  await phone.goto('/');
  await expect(phone.getByRole('button', { name: 'Join ACAC' })).toBeVisible();
  await phone.waitForLoadState('networkidle');
  await save(phone, 'welcome');
});

test('cards', async ({ phone, newPhone }) => {
  await signIn(phone, DEMO.member);
  await expect(image(phone, 'Member photo')).toBeVisible();
  await save(phone, 'card-active');

  const unpaid = await newPhone();
  await signIn(unpaid, DEMO.unpaid);
  await expect(cardStatus(unpaid)).toHaveAccessibleName('Membership status: Not paid yet');
  await save(unpaid, 'card-not-paid');
});

test('exec screens', async ({ phone }) => {
  await phone.context().grantPermissions([]);
  await signIn(phone, DEMO.exec);

  await phone.goto('/members');
  for (const name of ['Demo Exec', 'Demo Owner', 'Mei Chen']) {
    await expect(phone.getByRole('button', { name }).locator('img')).toBeVisible();
  }
  await save(phone, 'members');

  await phone.goto('/members/danielwong');
  await expect(image(phone, 'New photo of Daniel Wong')).toBeVisible();
  await save(phone, 'member-photo-approval');

  await phone.goto('/events/demo-winter-social/scan');
  await checkInByName(phone, 'Demo Owner');
  await expect(phone.getByRole('alert').filter({ hasText: 'Member price' })).toBeVisible();
  await expect(image(phone, 'Photo of Demo Owner')).toBeVisible();
  await expect(phone.getByLabel('Name or email')).toHaveCount(0); // the name list has faded out
  await save(phone, 'scan-result');
});
