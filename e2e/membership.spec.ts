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
