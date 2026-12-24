// Same rule as src/domain/membershipYear.ts, which scripts can't import. A test in tests/scripts keeps them in agreement.
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: 'numeric' });

/** Membership year label ("2026-27") for a moment; the year starts Sept 1, Toronto time. */
export function membershipYear(at) {
  const part = (type) => Number(fmt.formatToParts(at).find((p) => p.type === type)?.value);
  const start = part('month') >= 9 ? part('year') : part('year') - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}
