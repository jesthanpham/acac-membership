import { isEmail, normalizeEmail } from './email';

export type CsvError = { line: number; message: string };
export type MemberCsvRow = { name: string; email: string };

type Rec = { line: number; fields: string[] };
type Read = { records: Rec[]; unclosedLine: number | null };

const DELIMITERS = [',', ';', '\t'];

/** Whether quoted text that spans lines contains an email cell, i.e. it has swallowed another row. */
const hasSwallowedRow = (quoted: string) =>
  /[\r\n]/.test(quoted) && quoted.split(/[,;\t\r\n]/).some((cell) => isEmail(cell.trim()));

/**
 * Minimal RFC 4180 reader: quotes, "" escapes, delimiters/newlines inside quotes, CRLF or LF. A quote only opens
 * a quoted field at its start; anywhere else it is a plain character, as in: Bob "B" Wu.
 * Stops at an unclosed quote and returns the line it starts on; that row and the rest are not returned.
 * A missing closing quote may be "closed" by a later row's quote, so a quote that spans lines also counts as
 * unclosed if more text follows its end in the same cell, or if it contains another row's email.
 */
function readRecords(text: string, delimiter: string): Read {
  const out: Rec[] = [];
  let fields: string[] = [];
  let cur = '';
  let inQuotes = false;
  let wasQuoted = false;
  let line = 1;
  let startLine = 1;
  let quoteLine = 1;
  let quoteStart = 0;
  const endField = () => {
    fields.push(cur);
    cur = '';
    wasQuoted = false;
  };
  const endRecord = () => {
    endField();
    out.push({ line: startLine, fields });
    fields = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
          const quoted = text.slice(quoteStart, i);
          const next = text.slice(i + 1, i + 200).replace(delimiter === '\t' ? /^ +/ : /^[ \t]+/, '')[0];
          const textFollows = next !== undefined && next !== delimiter && next !== '\r' && next !== '\n';
          if (hasSwallowedRow(quoted) || (/[\r\n]/.test(quoted) && textFollows)) return { records: out, unclosedLine: quoteLine };
        }
      } else {
        if (c === '\n') line++;
        cur += c;
      }
    } else if (c === '"' && !wasQuoted && cur.trim() === '') {
      inQuotes = true;
      wasQuoted = true;
      cur = '';
      quoteLine = line;
      quoteStart = i + 1;
    } else if (c === delimiter) endField();
    else if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRecord();
      line++;
      startLine = line;
    } else cur += c;
  }
  if (inQuotes) return { records: out, unclosedLine: quoteLine };
  if (cur !== '' || fields.length > 0) endRecord();
  return { records: out, unclosedLine: null };
}

/** Pasted spreadsheets carry invisible characters that make two identical-looking emails differ. */
const cleanCell = (raw: string | undefined) =>
  (raw ?? '').replace(/[\u00AD\u200B-\u200F\u2060\uFEFF]/g, '').replace(/[\u00A0\u202F]/g, ' ').trim();

const cleanEmail = (raw: string | undefined) =>
  normalizeEmail(cleanCell(raw).replace(/^mailto:/i, '').replace(/\.+$/, ''));

/** Best match first. Each header is tried against every pattern before the next pattern. */
const EMAIL_HEADERS = [/^e-?mail$/, /^e-?mail address$/, /e-?mail/];
const FULL_NAME_HEADERS = [/^name$/, /^full name$/, /\bfirst\b.*\blast\b/, /\bfull name\b/];
const FIRST_NAME = /\b(first|given) ?name\b|^first$/;
const LAST_NAME = /\b(last|family) ?name\b|\bsurname\b|^last$/;
/** What older Google Forms call the email column. Elsewhere it is a nickname, so look at what is in it. */
const USERNAME = /^user ?name$/;
/** Columns that name something other than the member. */
const OTHER_NAME = /user ?name|file ?name|nick ?name|preferred|emergency|parent|guardian|club|event|company|bank|sender/;

type Columns = { email: number; names: number[] };

function findColumns(header: string[], rows: Rec[]): Columns {
  const heads = header.map((h) => cleanCell(h).toLowerCase().replace(/\s+/g, ' '));
  const where = (test: (h: string, i: number) => boolean) => heads.flatMap((h, i) => (test(h, i) ? [i] : []));

  const emailsIn = (col: number) => rows.filter((r) => isEmail(cleanEmail(r.fields[col]))).length;
  let email = -1;
  for (const pattern of EMAIL_HEADERS) {
    const hits = where((h) => pattern.test(h));
    if (hits.length === 0) continue;
    // "Can we email you?" also mentions email, so take the column that actually holds addresses.
    email = hits.reduce((best, col) => (emailsIn(col) > emailsIn(best) ? col : best));
    break;
  }

  if (email < 0 || emailsIn(email) === 0) {
    const username = where((h, i) => USERNAME.test(h) && emailsIn(i) > rows.length / 2)[0];
    if (username !== undefined) email = username;
  }

  const usable = (h: string, i: number) => i !== email && !OTHER_NAME.test(h);
  for (const pattern of FULL_NAME_HEADERS) {
    const hit = where((h, i) => usable(h, i) && pattern.test(h))[0];
    if (hit !== undefined) return { email, names: [hit] };
  }
  const first = where((h, i) => usable(h, i) && FIRST_NAME.test(h))[0];
  const last = where((h, i) => usable(h, i) && LAST_NAME.test(h))[0];
  if (first !== undefined && last !== undefined) return { email, names: [first, last] };
  const any = where((h, i) => usable(h, i) && h.includes('name'))[0] ?? first ?? last;
  return { email, names: any === undefined ? [] : [any] };
}

const notBlank = (r: Rec) => r.fields.some((f) => cleanCell(f) !== '');

/** Read with each delimiter and keep the one whose header makes sense; with none, the one that splits it most. */
function readBest(text: string): { read: Read; records: Rec[]; columns: Columns } {
  const tries = DELIMITERS.map((d) => {
    const read = readRecords(text, d);
    const records = read.records.filter(notBlank);
    const columns = findColumns(records[0]?.fields ?? [], records.slice(1));
    const found = (columns.email >= 0 ? 1 : 0) + (columns.names.length > 0 ? 1 : 0);
    return { read, records, columns, found, width: records[0]?.fields.length ?? 0 };
  });
  return tries.reduce((best, t) => (t.found > best.found || (t.found === best.found && t.width > best.width) ? t : best));
}

/**
 * Names and emails from a member list exported by Google Forms, Sheets or Excel. Separated by commas, semicolons or
 * tabs; the columns are found by their headers.
 */
export function parseMemberCsv(text: string): { rows: MemberCsvRow[]; errors: CsvError[] } {
  const { read, records, columns } = readBest(text.replace(/^\uFEFF/, ''));
  const unclosed: CsvError[] =
    read.unclosedLine === null
      ? []
      : [{
          line: read.unclosedLine,
          message: 'Unclosed quote ("). This line and everything after it was not read. Fix the quote and load the list again',
        }];
  if (!records[0] && unclosed.length) return { rows: [], errors: unclosed };
  if (columns.email < 0) return { rows: [], errors: [{ line: 1, message: 'No email column' }] };
  if (columns.names.length === 0) return { rows: [], errors: [{ line: 1, message: 'No name column' }] };

  const rows: MemberCsvRow[] = [];
  const errors: CsvError[] = [];
  const seen = new Map<string, number>();
  for (const rec of records.slice(1)) {
    const name = columns.names.map((c) => cleanCell(rec.fields[c])).filter(Boolean).join(' ');
    const email = cleanEmail(rec.fields[columns.email]);
    if (!isEmail(email)) errors.push({ line: rec.line, message: 'Not a valid email' });
    else if (!name) errors.push({ line: rec.line, message: 'Missing name' });
    else if (seen.has(email)) errors.push({ line: rec.line, message: `Duplicate email (first seen on line ${seen.get(email)})` });
    else {
      seen.set(email, rec.line);
      rows.push({ name, email });
    }
  }
  return { rows, errors: [...errors, ...unclosed] };
}
