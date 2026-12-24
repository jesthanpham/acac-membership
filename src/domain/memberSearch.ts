/** Letters that have no accent-stripped form in Unicode, so NFD leaves them alone. */
const PLAIN: Record<string, string> = { đ: 'd', ð: 'd', ø: 'o', ł: 'l', ß: 'ss', æ: 'ae', œ: 'oe', ı: 'i' };

/** Lowercase without accents: "Đặng Renée" becomes "dang renee". */
export function foldText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/[đðøłßæœı]/g, (c) => PLAIN[c]);
}

const PUNCTUATION = /['’`.\-]/g;

/** "Jean-Luc O'Brien" gives jeanluc, jean, luc, obrien, o, brien. */
function nameWords(name: string): string[] {
  const words = foldText(name).split(/\s+/);
  return words.flatMap((w) => [w.replace(PUNCTUATION, ''), ...w.split(PUNCTUATION)]).filter(Boolean);
}

/**
 * True if every word of the query starts a word of the name (in any order) or appears somewhere in the email.
 * Ignores accents and case. An empty query matches everyone.
 */
export function matchesSearch(person: { name: string; email: string }, query: string): boolean {
  const terms = foldText(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const words = nameWords(person.name ?? '');
  const email = foldText(person.email ?? '');
  return terms.every((t) => {
    const bare = t.replace(PUNCTUATION, '');
    return email.includes(t) || (bare !== '' && words.some((w) => w.startsWith(bare)));
  });
}

/** The rows that match, in the order given. */
export function filterMembers<T extends { name: string; email: string }>(rows: T[], query: string): T[] {
  return rows.filter((r) => matchesSearch(r, query));
}
