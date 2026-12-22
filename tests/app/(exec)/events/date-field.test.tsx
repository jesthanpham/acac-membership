import { act, render } from '@testing-library/react-native';
import { useState } from 'react';
import { Platform } from 'react-native';
import { DateField } from '@/exec/DateField';

const mockDates: string[] = [];
function Form() {
  const [date, setDate] = useState('2027-01-15');
  mockDates.push(date);
  return <DateField label="Event date" value={date} onChange={setDate} error={date ? null : 'Pick a real date.'} />;
}

test("on the web it is the browser's date picker, and clearing it shows the error", async () => {
  const os = jest.replaceProperty(Platform, 'OS', 'web');
  const view = await render(<Form />);
  type Node = { type: string; props: Record<string, any>; children: (Node | string)[] | null };
  const find = (n: Node | string | null): Node | null =>
    !n || typeof n === 'string' ? null : n.type === 'input' ? n : (n.children ?? []).map(find).find(Boolean) ?? null;
  const input = () => find(view.toJSON() as unknown as Node)!;
  expect(input().props).toMatchObject({ type: 'date', value: '2027-01-15', 'aria-label': 'Event date', 'aria-invalid': false });
  await act(async () => input().props.onChange({ target: { value: '' } }));
  expect(mockDates.at(-1)).toBe('');
  expect(input().props['aria-invalid']).toBe(true);
  expect(view.getByText('Pick a real date.')).toBeTruthy();
  os.restore();
});
