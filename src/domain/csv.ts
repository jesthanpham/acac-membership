import { isEmail, normalizeEmail } from './email';

export type CsvError = { line: number; message: string };
export type MemberCsvRow = { name: string; email: string };

type Rec = { line: number; fields: string[] };

/** Minimal RFC 4180 reader: quotes, "" escapes, commas/newlines inside quotes, CRLF or LF. */
function readRecords(input: string): Rec[] {
  const text = input.replace(/^﻿/, '');
  const out: Rec[] = [];
  let fields: string[] = [];
  let cur = '';
  let inQuotes = false;
  let line = 1;
  let startLine = 1;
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
        } else inQuotes = false;
      } else {
        if (c === '\n') line++;
        cur += c;
      }
    } else if (c === '"') inQuotes = true;
    else if (c === ',') endField();
    else if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRecord();
      line++;
      startLine = line;
    } else cur += c;
  }
  if (cur !== '' || fields.length > 0) endRecord();
  return out;
}

export function parseMemberCsv(text: string): { rows: MemberCsvRow[]; errors: CsvError[] } {
  const records = readRecords(text).filter((r) => !(r.fields.length === 1 && r.fields[0].trim() === ''));
  const header = records[0];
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
  return { rows, errors };
}
