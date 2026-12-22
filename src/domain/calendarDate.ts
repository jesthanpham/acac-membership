/** True for a "YYYY-MM-DD" that exists: not 2026-02-30 or 2026-13-01. */
export function isCalendarDate(s: string): boolean {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(s)) return false;
  const at = new Date(`${s}T00:00:00Z`);
  // Some engines roll Feb 30 over to March instead of refusing it.
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === s;
}
