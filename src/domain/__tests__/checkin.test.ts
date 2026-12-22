import type { CheckinDoc } from '@/types';
import { checkinOutcome } from '../checkin';

const existing = { uid: 'u', name: 'N', scannedBy: 'e' } as CheckinDoc;

describe('checkinOutcome', () => {
  it('admits an active member', () => {
    expect(checkinOutcome('active', null)).toBe('member');
  });
  it('flags a duplicate', () => {
    expect(checkinOutcome('active', existing)).toBe('duplicate');
  });
  it('rejects expired and pending', () => {
    expect(checkinOutcome('expired', null)).toBe('not-member');
    expect(checkinOutcome('pending', null)).toBe('not-member');
  });
  it('singles out a paid member with no approved photo, but not on a second scan or when unpaid', () => {
    expect(checkinOutcome('active', null, false)).toBe('member-no-photo');
    expect(checkinOutcome('active', existing, false)).toBe('duplicate');
    expect(checkinOutcome('expired', null, false)).toBe('not-member');
  });
});
