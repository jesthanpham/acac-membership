import type { Role } from '../types';

/** Execs and owners: everyone who may use the exec screens. */
export function isExecRole(role: Role | null | undefined): boolean {
  return role === 'exec' || role === 'owner';
}
