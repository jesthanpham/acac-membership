export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** The longest address mail servers accept, and far under Firestore's 1500-byte limit for a doc id. */
const MAX_LENGTH = 254;

/**
 * An email that is also safe as a Firestore doc id (importedMembers/{email}): no whitespace, no "/", which would
 * split the path, and not "__...__", which Firestore reserves. The "@" already rules out "." and "..".
 */
export function isEmail(s: string): boolean {
  return s.length <= MAX_LENGTH && !/^__.*__$/.test(s) && /^[^\s@/<>,;:"]+@[^\s@/<>,;:".]+(\.[^\s@/<>,;:".]+)+$/.test(s);
}
