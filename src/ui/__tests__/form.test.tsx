import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { color } from '../theme';
import { Button, Field } from '../form';

const luminance = (hex: string) => {
  const lum = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = [1, 3, 5].map((i) => lum(parseInt(hex.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('a Field is named by its placeholder, so screen readers announce what to type', async () => {
  await render(<Field placeholder="Email" />);
  expect(screen.getByLabelText('Email')).toBeTruthy();
});

test('an explicit accessibilityLabel wins over the placeholder', async () => {
  await render(<Field placeholder="YYYY-MM-DD" accessibilityLabel="Event date" />);
  expect(screen.getByLabelText('Event date')).toBeTruthy();
  expect(screen.queryByLabelText('YYYY-MM-DD')).toBeNull();
});

test('a Field shows its label above the input, so the name is visible once the user starts typing', async () => {
  await render(<Field placeholder="Email" />);
  expect(screen.getByText('Email', { includeHiddenElements: true })).toBeTruthy();
  await render(<Field label="Date" placeholder="YYYY-MM-DD" accessibilityLabel="Event date (YYYY-MM-DD)" />);
  expect(screen.getByText('Date', { includeHiddenElements: true })).toBeTruthy();
});

test('a placeholder that only repeats the label is hidden; a different one is a visible hint with AA contrast', async () => {
  await render(<Field placeholder="Email" />);
  expect(screen.getByPlaceholderText('Email').props.placeholderTextColor).toBe('transparent');
  await render(<Field label="Date" placeholder="YYYY-MM-DD" />);
  const hint = screen.getByPlaceholderText('YYYY-MM-DD').props.placeholderTextColor as string;
  expect(contrast(hint, color.surface)).toBeGreaterThanOrEqual(4.5);
});

test('the theme text colours keep AA contrast on the grounds they are used on', () => {
  const pairs: [string, string][] = [
    [color.ink, color.paper],
    [color.muted, color.paper],
    [color.muted, color.surface],
    [color.onDark, color.forest],
    [color.onDark, color.brand],
    [color.warning, color.warningBg],
    [color.error, color.errorBg],
    [color.forest, color.successBg],
    [color.onDark, color.success],
    [color.onDark, color.duplicate],
    [color.onAmber, color.warningField],
    [color.onDark, color.error],
    [color.onDark, color.neutral],
    [color.disabledText, color.disabledBg],
    [color.error, color.surface],
    [color.error, color.paper],
    [color.successText, color.successBg],
    [color.neutral, color.sunken],
    [color.muted, color.sunken],
    [color.ink, color.hover],
    [color.ink, color.photo],
    [color.ink, color.page],
    [color.muted, color.page],
    [color.success, color.surface], // status words in a list
    [color.success, color.hover],
    [color.warning, color.surface],
    [color.warning, color.hover],
    [color.muted, color.hover],
    [color.forest, color.hover],
  ];
  for (const [fg, bg] of pairs) expect([fg, bg, contrast(fg, bg) >= 4.5]).toEqual([fg, bg, true]);
});

test('input and button borders are at least 3:1 on every ground they sit on', () => {
  for (const bg of [color.paper, color.surface]) expect(contrast(color.lineStrong, bg)).toBeGreaterThanOrEqual(3);
});

test('the door colours differ in lightness, not only hue', () => {
  const fields = [color.warningField, color.success, color.error, color.duplicate];
  for (let i = 1; i < fields.length; i++) expect(contrast(fields[i - 1], fields[i])).toBeGreaterThanOrEqual(1.2);
  expect(contrast(color.success, color.duplicate)).toBeGreaterThanOrEqual(2);
  expect(contrast(color.error, color.duplicate)).toBeGreaterThanOrEqual(2);
});

test('a Field shows its error in place of the hint', async () => {
  const view = await render(<Field placeholder="Email" hint="Use your school email" />);
  expect(screen.getByText('Use your school email')).toBeTruthy();
  await view.rerender(<Field placeholder="Email" hint="Use your school email" error="Enter an email." />);
  expect(screen.getByText('Enter an email.')).toBeTruthy();
  expect(screen.queryByText('Use your school email')).toBeNull();
});

test('a hidden label still names the field', async () => {
  await render(<Field label="Search" hideLabel placeholder="Name or email" />);
  expect(screen.getByLabelText('Search')).toBeTruthy();
  expect(screen.queryByText('Search', { includeHiddenElements: true })).toBeNull();
});

test('a busy Button ignores presses and is announced as busy; a plain one works', async () => {
  const onPress = jest.fn();
  const view = await render(<Button label="Save" onPress={onPress} busy />);
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  expect(onPress).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Save' })).toBeBusy();
  await view.rerender(<Button label="Save" onPress={onPress} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  expect(onPress).toHaveBeenCalledTimes(1);
});

test('a field is named by its label, not by its example text', async () => {
  await render(<Field label="Discount" placeholder="10% off" />);
  expect(screen.getByLabelText('Discount').props.placeholder).toBe('10% off');
  expect(screen.queryByLabelText('10% off')).toBeNull();
});

test('the place where an error appears is there before the error', async () => {
  const live = () => screen.container.queryAll((el) => el.props.accessibilityLiveRegion === 'polite');
  const view = await render(<Field label="Name" />);
  const [region] = live();
  expect(region).toBeTruthy();
  await view.rerender(<Field label="Name" error="Enter the name." />);
  expect(live()[0]).toBe(region);
  expect(within(region).getByText('Enter the name.')).toBeTruthy();
});
