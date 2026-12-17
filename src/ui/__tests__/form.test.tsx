import { render, screen } from '@testing-library/react-native';
import { Field } from '../form';

test('a Field is named by its placeholder, so screen readers announce what to type', async () => {
  await render(<Field placeholder="Email" />);
  expect(screen.getByLabelText('Email')).toBeTruthy();
});

test('an explicit accessibilityLabel wins over the placeholder', async () => {
  await render(<Field placeholder="YYYY-MM-DD" accessibilityLabel="Event date" />);
  expect(screen.getByLabelText('Event date')).toBeTruthy();
  expect(screen.queryByLabelText('YYYY-MM-DD')).toBeNull();
});

test('the placeholder grey has at least 4.5:1 contrast on the white field (WCAG AA)', async () => {
  await render(<Field placeholder="Email" />);
  const hex = screen.getByPlaceholderText('Email').props.placeholderTextColor as string;
  const lum = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = [1, 3, 5].map((i) => lum(parseInt(hex.slice(i, i + 2), 16)));
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  expect(1.05 / (l + 0.05)).toBeGreaterThanOrEqual(4.5);
});
