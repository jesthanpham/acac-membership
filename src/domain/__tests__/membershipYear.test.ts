import { formatYear, membershipYear } from '../membershipYear';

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
});
