import { formatValidUntil, formatYear, isYearLabel, membershipYear, shiftYear, validUntil } from '../membershipYear';

describe('membershipYear', () => {
  it('starts the new year at midnight Toronto on Sept 1', () => {
    expect(membershipYear(new Date('2026-09-01T04:00:00Z'))).toBe('2026-27');
  });
  it('is still the old year one second earlier', () => {
    expect(membershipYear(new Date('2026-09-01T03:59:59Z'))).toBe('2025-26');
  });
  it('covers the end of August', () => {
    expect(membershipYear(new Date('2027-08-31T12:00:00Z'))).toBe('2026-27');
  });
  it('formats with an en dash', () => {
    expect(formatYear('2026-27')).toBe('2026–27');
  });
  it('steps between years, across the century too', () => {
    expect(shiftYear('2026-27', 1)).toBe('2027-28');
    expect(shiftYear('2026-27', -1)).toBe('2025-26');
    expect(shiftYear('2098-99', 1)).toBe('2099-00');
  });
  it.each(['2026-27', '2099-00'])('%s is valid until its very last moment', (year) => {
    expect(membershipYear(validUntil(year))).toBe(year);
    expect(membershipYear(new Date(validUntil(year).getTime() + 1))).toBe(shiftYear(year, 1));
  });
  it('writes the last day as text', () => {
    expect(formatValidUntil('2026-27')).toBe('Aug 31, 2027');
    expect(formatValidUntil('2099-00')).toBe('Aug 31, 2100');
  });
  it('knows a real label', () => {
    expect(['2026-27', '2099-00'].every(isYearLabel)).toBe(true);
    expect(['2026-28', '2026', '26-27', '', undefined, 2026].some(isYearLabel)).toBe(false);
  });
});
