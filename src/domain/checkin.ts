import type { CheckinDoc } from '@/types';
import type { cardStatus } from './cardStatus';

export type DoorOutcome = 'member' | 'member-no-photo' | 'duplicate' | 'not-member';

export function checkinOutcome(
  status: ReturnType<typeof cardStatus>,
  existing: CheckinDoc | null,
  hasPhoto = true,
): DoorOutcome {
  if (status !== 'active') return 'not-member';
  if (existing) return 'duplicate';
  return hasPhoto ? 'member' : 'member-no-photo';
}
