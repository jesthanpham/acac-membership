import { isEmail, normalizeEmail } from './email';

export type CsvError = { line: number; message: string };
export type MemberCsvRow = { name: string; email: string };

type Rec = { line: number; fields: string[] };

/** Whether quoted text that spans lines contains an email cell, i.e. it has swallowed another row. */
const hasSwallowedRow = (quoted: string) =>
  /[\r\n]/.test(quoted) && quoted.split(/[,\r\n]/).some((cell) => isEmail(cell.trim()));

/**
 * Minimal RFC 4180 reader: quotes, "" escapes, commas/newlines inside quotes, CRLF or LF.
 * Stops at an unclosed quote and returns the line it starts on; that row and the rest are not returned.
 * A missing closing quote may be "closed" by a later row's quote, so a quote that spans lines also counts as
 * unclosed if more text follows its end in the same cell, or if it contains another row's email.
 */
function readRecords(input: string): { records: Rec[]; unclosedLine: number | null } {
  const text = input.replace(/^﻿/, '');
  const out: Rec[] = [];
  let fields: string[] = [];
  let cur = '';
  let inQuotes = false;
  let line = 1;
  let startLine = 1;
  let quoteLine = 1;
  let quoteStart = 0;
  const endField = () => {
    fields.push(cur);
    cur = '';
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
          const textFollows = /^[ \t]*[^ \t,\r\n]/.test(text.slice(i + 1, i + 200));
          if (hasSwallowedRow(quoted) || (/[\r\n]/.test(quoted) && textFollows)) return { records: out, unclosedLine: quoteLine };
        }
      } else {
        if (c === '\n') line++;
        cur += c;
      }
    } else if (c === '"') {
      inQuotes = true;
      quoteLine = line;
      quoteStart = i + 1;
    } else if (c === ',') endField();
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

export function parseMemberCsv(text: string): { rows: MemberCsvRow[]; errors: CsvError[] } {
  const read = readRecords(text);
  const unclosed: CsvError[] =
    read.unclosedLine === null
      ? []
      : [{
          line: read.unclosedLine,
          message: 'Unclosed quote ("). This line and everything after it was not read. Fix the quote and load the list again',
        }];
  const records = read.records.filter((r) => !(r.fields.length === 1 && r.fields[0].trim() === ''));
  const header = records[0];
  if (!header && unclosed.length) return { rows: [], errors: unclosed };
  const headerCells = header ? header.fields.map((f) => f.trim().toLowerCase()) : [];
  const emailCol = headerCells.indexOf('email');
  const nameCol = headerCells.indexOf('name');
  if (emailCol < 0) return { rows: [], errors: [{ line: 1, message: 'No email column' }] };
  if (nameCol < 0) return { rows: [], errors: [{ line: 1, message: 'No name column' }] };

  const rows: MemberCsvRow[] = [];
  const errors: CsvError[] = [];
  const seen = new Map<string, number>();
  for (const rec of records.slice(1)) {
    const name = (rec.fields[nameCol] ?? '').trim();
    const email = normalizeEmail(rec.fields[emailCol] ?? '');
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
