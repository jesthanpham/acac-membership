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
