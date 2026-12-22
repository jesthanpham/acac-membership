import type { Timestamp } from 'firebase/firestore';
import { cardStatus, isPaid } from '../cardStatus';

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
  describe('a payment that was undone', () => {
    const undone = { voidedAt: {} as Timestamp, voidedBy: 'exec1' };
    it('does not make the card active', () => {
      expect(cardStatus([{ year: '2026-27', ...undone }], oct)).toBe('pending');
      expect(cardStatus([{ year: '2025-26' }, { year: '2026-27', ...undone }], oct)).toBe('expired');
      expect(cardStatus([{ year: '2025-26', ...undone }], oct)).toBe('pending');
    });
    it('is told apart from old docs without the fields and new ones with nulls', () => {
      expect([isPaid({}), isPaid({ voidedAt: null, voidedBy: null }), isPaid(undone), isPaid(null)]).toEqual([true, true, false, false]);
    });
  });
});
