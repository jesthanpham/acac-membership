const fmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Toronto',
  year: 'numeric',
  month: 'numeric',
});

/** Membership year label ("2026-27") for a moment; the year starts Sept 1, Toronto time. */
export function membershipYear(at: Date): string {
  const parts = fmt.formatToParts(at);
  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  const start = month >= 9 ? year : year - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

/** On-screen form of a year label, with an en dash. */
export function formatYear(year: string): string {
  return year.replace('-', '–');
}

/** True for a well-formed label: four-digit start year, then the last two digits of the next one. */
export function isYearLabel(year: unknown): year is string {
  return typeof year === 'string' && /^\d{4}-\d{2}$/.test(year) && Number(year.slice(5)) === (Number(year.slice(0, 4)) + 1) % 100;
}

/** The label `by` years later (negative for earlier): shiftYear("2026-27", 1) is "2027-28". */
export function shiftYear(year: string, by: number): string {
  const start = Number(year.slice(0, 4)) + by;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

/** The last moment of a membership year: the end of August 31, Toronto time (always UTC-4 at that time of year). */
export function validUntil(year: string): Date {
  return new Date(Date.UTC(Number(year.slice(0, 4)) + 1, 8, 1, 4) - 1);
}

const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Toronto', year: 'numeric', month: 'short', day: 'numeric' });

/** The last day of a membership year as text: "Aug 31, 2027" for "2026-27". */
export function formatValidUntil(year: string): string {
  return dayFmt.format(validUntil(year));
}
