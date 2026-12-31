import { cardStatus, expect, joinClub, openMember, signIn, test, DEMO } from './app';

test('a student joins at the booth without a photo and is told to pay an exec', async ({ phone }) => {
  await joinClub(phone);
  await expect(cardStatus(phone)).toHaveAccessibleName('Membership status: Not paid yet');
  await expect(phone.getByText('Show this to an exec to pay')).toBeVisible();
});

test("marking a member paid, and undoing it, changes the card on the member's phone without a reload", async ({ phone, newPhone }) => {
  const member = await joinClub(phone);
  const exec = await newPhone();
  await signIn(exec, DEMO.exec);
  await openMember(exec, member.last, member.name);

  await exec.getByRole('button', { name: 'Mark paid: cash' }).click();
  await exec.getByRole('dialog').getByRole('button', { name: 'Mark paid' }).click();
  await expect(exec.getByText('Marked paid: cash.')).toBeVisible();
  // Not "Active": nobody has approved a photo of them.
  await expect(cardStatus(phone)).toHaveAccessibleName('Membership status: Paid');
  await expect(phone.getByText('Photo not approved yet. Show photo ID.')).toBeVisible();

  await exec.getByRole('button', { name: 'Undo payment' }).click();
  await exec.getByRole('dialog').getByRole('button', { name: 'Undo payment' }).click();
  await expect(exec.getByText('Payment undone.')).toBeVisible();
  await expect(cardStatus(phone)).toHaveAccessibleName('Membership status: Not paid yet');
});

test('a member sends two photos, and an exec sees the second one', async ({ phone, newPhone }) => {
  const member = await joinClub(phone);
  for (const sent of [1, 2]) {
    await phone.goto('/photo');
    const picker = phone.waitForEvent('filechooser');
    await phone.getByRole('button', { name: 'Choose from library' }).click();
    await (await picker).setFiles('scripts/demo/benz-pham.jpg');
    await expect(phone.getByRole('img', { name: 'Your new photo' }), `photo ${sent}`).toBeVisible();
    await phone.getByRole('button', { name: 'Send for approval' }).click();
    await expect(phone.getByText('Sent. Photo waiting for approval.')).toBeVisible();
  }
  const exec = await newPhone();
  await signIn(exec, DEMO.exec);
  await openMember(exec, member.last, member.name);
  await expect(exec.getByRole('img', { name: `New photo of ${member.name}` })).toBeVisible();
});
