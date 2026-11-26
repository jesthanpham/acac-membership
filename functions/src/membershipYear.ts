// Duplicate of src/domain/membershipYear.ts (the source of truth); functions is a separate
// package and cannot import from the app. A test in tests/functions keeps the two in agreement.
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
