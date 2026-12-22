import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { initials } from '../initials';
import { Banner, Chip, ConfirmSheet, EmptyState, ListRow, MenuRow, Notice, Stat, StatusBadge } from '../kit';

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));

describe('ConfirmSheet', () => {
  const sheet = { title: 'Undo this payment?', body: 'The card stops working.', confirmLabel: 'Undo payment' };

  test('shows nothing until visible, then the question and both answers', async () => {
    const onConfirm = jest.fn();
    const onCancel = jest.fn();
    const view = await render(<ConfirmSheet {...sheet} visible={false} onConfirm={onConfirm} onCancel={onCancel} />);
    expect(screen.queryByText('Undo this payment?')).toBeNull();
    await view.rerender(<ConfirmSheet {...sheet} visible onConfirm={onConfirm} onCancel={onCancel} />);
    expect(screen.getByRole('header', { name: 'Undo this payment?' })).toBeTruthy();
    await press('Cancel');
    expect([onConfirm.mock.calls.length, onCancel.mock.calls.length]).toEqual([0, 1]);
    await press('Undo payment');
    expect([onConfirm.mock.calls.length, onCancel.mock.calls.length]).toEqual([1, 1]);
  });

  test('while busy it can be neither confirmed again nor closed', async () => {
    const onConfirm = jest.fn();
    const onCancel = jest.fn();
    await render(<ConfirmSheet {...sheet} visible busy error="Try again." onConfirm={onConfirm} onCancel={onCancel} />);
    await press('Undo payment');
    await press('Cancel');
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByText('Try again.')).toBeTruthy();
  });
});

test('a Chip is announced as on or off', async () => {
  const onPress = jest.fn();
  const view = await render(<Chip label="Photo waiting" count={3} selected={false} onPress={onPress} />);
  const chip = () => screen.getByRole('checkbox', { name: 'Photo waiting, 3' });
  expect(chip()).not.toBeChecked();
  await fireEvent.press(chip());
  expect(onPress).toHaveBeenCalledTimes(1);
  await view.rerender(<Chip label="Photo waiting" count={3} selected onPress={onPress} />);
  expect(chip()).toBeChecked();
});

test('status badges use the agreed words', async () => {
  await render(
    <>
      <StatusBadge status="active" />
      <StatusBadge status="unpaid" />
      <StatusBadge status="expired" />
    </>,
  );
  for (const word of ['Active', 'Not paid yet', 'Expired']) expect(screen.getByText(word)).toBeTruthy();
});

test('an error Notice is an alert; other tones are not', async () => {
  const view = await render(<Notice tone="error">Broken</Notice>);
  expect(screen.root?.props.accessibilityRole).toBe('alert');
  await view.rerender(<Notice tone="success">Saved</Notice>);
  expect(screen.root?.props.accessibilityRole).toBeUndefined();
});

test('ListRow keeps its trailing control apart from the row press', async () => {
  const open = jest.fn();
  const hide = jest.fn();
  await render(
    <ListRow
      title="Mai Tran"
      accessibilityLabel="Open Mai Tran"
      onPress={open}
      status={<StatusBadge status="active" />}
      trailing={<Text accessibilityRole="button" accessibilityLabel="Hide" onPress={hide}>Hide</Text>}
    />,
  );
  await press('Hide');
  expect([open.mock.calls.length, hide.mock.calls.length]).toEqual([0, 1]);
  await press('Open Mai Tran');
  expect(open).toHaveBeenCalledTimes(1);
});

test('MenuRow, Banner and EmptyState run their actions', async () => {
  const signOut = jest.fn();
  const reload = jest.fn();
  const later = jest.fn();
  const add = jest.fn();
  await render(
    <>
      <MenuRow label="Sign out" onPress={signOut} />
      <Banner text="Update ready" actionLabel="Reload" onAction={reload} onDismiss={later} />
      <EmptyState icon="calendar" title="No events yet" actionLabel="New event" onAction={add} />
    </>,
  );
  for (const [name, fn] of [['Sign out', signOut], ['Reload', reload], ['Dismiss', later], ['New event', add]] as const) {
    await press(name);
    expect(fn).toHaveBeenCalledTimes(1);
  }
});

test('a Stat is read as one phrase', async () => {
  await render(<Stat label="Checked in" value={42} />);
  expect(screen.getByLabelText('Checked in: 42')).toBeTruthy();
});

test('initials take the first and last word', () => {
  expect(initials('Mai Anh Tran')).toBe('MT');
  expect(initials('  madonna ')).toBe('M');
  expect(initials('陈 伟')).toBe('陈伟');
  expect(initials('')).toBe('');
});
