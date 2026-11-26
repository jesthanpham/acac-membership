import { cardStatus } from '../cardStatus';

const oct = new Date('2026-10-15T16:00:00Z');

describe('cardStatus', () => {
  it('is pending when never paid', () => {
    expect(cardStatus([], oct)).toBe('pending');
  });
  it('is expired when only paid in an earlier year', () => {
    expect(cardStatus([{ year: '2025-26' }], oct)).toBe('expired');
  });
  it('is active when paid this year', () => {
    expect(cardStatus([{ year: '2025-26' }, { year: '2026-27' }], oct)).toBe('active');
  });
});
