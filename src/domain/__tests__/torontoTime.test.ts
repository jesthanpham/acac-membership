import { torontoDate, torontoTime } from '../torontoTime';

test('formats HH:MM in Toronto time (EDT and EST)', () => {
  expect(torontoTime(new Date('2026-09-10T23:05:00Z'))).toBe('19:05');
  expect(torontoTime(new Date('2026-01-10T05:00:00Z'))).toBe('00:00');
});
test('date rolls over on Toronto midnight', () => {
  expect(torontoDate(new Date('2026-09-11T03:30:00Z'))).toBe('2026-09-10');
  expect(torontoDate(new Date('2026-09-11T04:30:00Z'))).toBe('2026-09-11');
});
