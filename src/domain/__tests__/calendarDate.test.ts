import { isCalendarDate } from '../calendarDate';

test.each(['2026-09-10', '2028-02-29', '2026-12-31'])('%s is a date', (s) => {
  expect(isCalendarDate(s)).toBe(true);
});
test.each(['2026-02-29', '2026-04-31', '2026-13-01', '2026-00-10', '2026-1-5', '0026-01-05', '2026-09-10T00', ''])('"%s" is not', (s) => {
  expect(isCalendarDate(s)).toBe(false);
});
