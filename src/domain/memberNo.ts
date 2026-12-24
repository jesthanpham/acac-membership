/** A member number as people read it: at least four digits ("0142"). Null if they have none yet. */
export function formatMemberNo(n: number | null | undefined): string | null {
  return typeof n === 'number' ? String(n).padStart(4, '0') : null;
}
