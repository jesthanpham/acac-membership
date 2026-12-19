import { render, screen } from '@testing-library/react-native';
import { color } from '../theme';
import { Field } from '../form';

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
    [color.forest, color.mint],
    [color.onDark, color.brand],
    [color.warn, color.warnBg],
    [color.bad, color.badBg],
    [color.forest, color.goodBg],
    [color.onDark, color.member],
    [color.onDark, color.duplicate],
    [color.onAmber, color.notMember],
    [color.onDark, color.bad],
    [color.onDark, color.grey],
    [color.onSeal, color.seal],
  ];
  for (const [fg, bg] of pairs) expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
});
