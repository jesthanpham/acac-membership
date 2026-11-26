import type { CheckinDoc } from '@/types';
import type { cardStatus } from './cardStatus';

export function checkinOutcome(
  status: ReturnType<typeof cardStatus>,
  existing: CheckinDoc | null,
): 'member' | 'duplicate' | 'not-member' {
  if (status !== 'active') return 'not-member';
  return existing ? 'duplicate' : 'member';
}
