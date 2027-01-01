import type { Role } from '../types';

/** Execs and owners: everyone who may use the exec screens. */
export function isExecRole(role: Role | null | undefined): boolean {
  return role === 'exec' || role === 'owner';
}

/**
 * The jobs only an owner does. Execs do the rest: payments, matching to the paid list, photos and the door. This only
 * hides buttons and pages; firestore.rules and storage.rules decide, so change both together.
 */
export type OwnerJob = 'importList' | 'exportPayments' | 'editEvents' | 'editPartners' | 'undoAnyPayment';
const ALSO_EXECS: readonly OwnerJob[] = [];

export function mayDo(role: Role | null | undefined, job: OwnerJob): boolean {
  return role === 'owner' || (role === 'exec' && ALSO_EXECS.includes(job));
}
