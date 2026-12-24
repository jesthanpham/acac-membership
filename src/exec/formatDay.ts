import { isCalendarDate } from '@/domain/calendarDate';
import { torontoDate } from '@/domain/torontoTime';

const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });

/** "2027-01-15" as "Fri, Jan 15, 2027". Anything that is not a real date is returned as it is. */
export function formatDay(date: string): string {
  return isCalendarDate(date) ? fmt.format(new Date(`${date}T00:00:00Z`)) : date;
}

/** The Ottawa day of a moment, written the same way. */
export const formatMoment = (at: Date): string => formatDay(torontoDate(at));
