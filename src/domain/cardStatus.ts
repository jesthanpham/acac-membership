import type { MembershipDoc } from '@/types';
import { membershipYear } from './membershipYear';

/** False for no membership and for one whose payment was undone. Old docs have no voided fields. */
export function isPaid(m: Pick<MembershipDoc, 'voidedAt' | 'voidedBy'> | null | undefined): boolean {
  return !!m && (m.voidedAt ?? null) === null && (m.voidedBy ?? null) === null;
}

export function cardStatus(
  memberships: Pick<MembershipDoc, 'year' | 'voidedAt' | 'voidedBy'>[],
  now: Date,
): 'active' | 'pending' | 'expired' {
  const paid = memberships.filter(isPaid);
  if (paid.length === 0) return 'pending';
  const current = membershipYear(now);
  return paid.some((m) => m.year === current) ? 'active' : 'expired';
}
