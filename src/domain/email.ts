export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** No whitespace, and no "/" (an email is the doc id in importedMembers/{email}, where "/" would split the path). */
export function isEmail(s: string): boolean {
  return /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(s);
}
