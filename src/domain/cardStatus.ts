import type { MembershipDoc } from '@/types';
import { membershipYear } from './membershipYear';

export function cardStatus(
  memberships: Pick<MembershipDoc, 'year'>[],
  now: Date,
): 'active' | 'pending' | 'expired' {
  if (memberships.length === 0) return 'pending';
  const current = membershipYear(now);
  return memberships.some((m) => m.year === current) ? 'active' : 'expired';
}
