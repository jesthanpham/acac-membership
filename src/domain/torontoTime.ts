import { serverDate } from './serverClock';

const timeFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Toronto', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const dateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit',
});

/** "HH:MM" (24 h) in Toronto time. */
export function torontoTime(at: Date): string {
  const p = timeFmt.formatToParts(at);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? '00';
  return `${get('hour')}:${get('minute')}`;
}

/** "YYYY-MM-DD" for the given moment in Toronto time. */
export function torontoDate(at: Date = serverDate()): string {
  const p = dateFmt.formatToParts(at);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}
