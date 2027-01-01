import { cardStatus, checkInByName, expect, joinClub, openMember, signIn, test, DEMO } from './app';

test('only an owner can make someone an exec or take it away', async ({ phone, newPhone }) => {
  const other = await joinClub(await newPhone());
  await signIn(phone, DEMO.exec);
  await openMember(phone, other.last, other.name);
  await expect(phone.getByRole('button', { name: 'Mark paid: cash' })).toBeVisible();
  await expect(phone.getByRole('button', { name: 'Make exec' })).toHaveCount(0);

  const owner = await newPhone();
  await signIn(owner, DEMO.owner);
  await openMember(owner, other.last, other.name);
  await owner.getByRole('button', { name: 'Make exec' }).click();
  await owner.getByRole('dialog').getByRole('button', { name: 'Make exec' }).click();
  await expect(owner.getByText(`${other.name} is an exec now.`)).toBeVisible();
  await expect(owner.getByRole('dialog')).toHaveCount(0);
  await expect(owner.getByRole('button', { name: 'Remove exec' })).toBeVisible();

  await openMember(phone, other.last, other.name);
  await expect(phone.getByRole('button', { name: 'Mark paid: cash' })).toBeVisible();
  await expect(phone.getByRole('button', { name: 'Remove exec' })).toHaveCount(0);
});

test('a member who opens the member list is sent back to their card', async ({ phone }) => {
  await signIn(phone, DEMO.member);
  await phone.goto('/members');
  await expect(cardStatus(phone)).toBeVisible();
  await expect(phone).toHaveURL('/');
  await expect(phone.getByRole('heading', { name: 'Members' })).toHaveCount(0);
  await expect(phone.getByText(DEMO.exec)).toHaveCount(0);
});

test('with the camera blocked, someone can be checked in by name, and only once', async ({ phone }) => {
  await phone.context().grantPermissions([]); // refuses everything, the camera included
  await signIn(phone, DEMO.exec);
  await phone.goto('/events/demo-winter-social/scan');
  await expect(phone.getByText('Camera access is blocked.')).toBeVisible();
  await expect(phone.getByText('Members: 2', { exact: true })).toBeVisible();

  // The seed already checked in the other demo members.
  await checkInByName(phone, 'Benz Pham');
  await expect(phone.getByRole('alert').filter({ hasText: 'Member price' })).toContainText('Benz Pham');
  await expect(phone.getByText('Members: 3', { exact: true })).toBeVisible();

  await checkInByName(phone, 'Benz Pham');
  await expect(phone.getByRole('alert').filter({ hasText: 'Already checked in' })).toContainText('Benz Pham');
});

test('the non-member count loads, goes up with +1 and shows on the event page', async ({ phone }) => {
  await signIn(phone, DEMO.exec);
  await phone.goto('/events/demo-winter-social/scan');
  await expect(phone.getByText('Non-members: 7', { exact: true })).toBeVisible();
  await phone.getByRole('button', { name: '+1 non-member' }).click();
  await expect(phone.getByText(/^Saving /)).toHaveCount(0);
  await expect(phone.getByText('Non-members: 8', { exact: true })).toBeVisible();
  // A fresh load, so this is the number that was saved.
  await phone.goto('/events/demo-winter-social');
  await expect(phone.getByLabel('Non-members: 8')).toBeVisible();
});

test('a list pasted from Google Forms is previewed, then imported without its bad line', async ({ phone }) => {
  await signIn(phone, DEMO.owner);
  await phone.goto('/import');
  await phone.getByLabel('Or paste the list').fill(
    [
      'Timestamp,Full Name,Email Address',
      '2026/12/01 6:02:11 PM EST,Priya Nair,priya.nair@example.com',
      '2026/12/01 6:05:40 PM EST,Sam Ito,sam.ito-at-example',
      '2026/12/01 6:09:03 PM EST,Jun Park,jun.park@example.com',
    ].join('\n'),
  );
  await expect(phone.getByLabel('Ready to import: 2')).toBeVisible();
  await expect(phone.getByLabel('Lines skipped: 1')).toBeVisible();
  await phone.getByRole('button', { name: '1 line will be skipped' }).click();
  await expect(phone.getByText('Line 3: Not a valid email')).toBeVisible();

  await phone.getByRole('button', { name: 'Import 2 people' }).click();
  await phone.getByRole('dialog').getByRole('button', { name: 'Import' }).click();
  await expect(phone.getByText(/^Imported 2 people for /)).toBeVisible();
  await expect(phone.getByLabel('New: 2')).toBeVisible();
});
