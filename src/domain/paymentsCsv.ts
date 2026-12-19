import type { PaymentMethod } from '../types';
import { torontoDate, torontoTime } from './torontoTime';

export type PaymentRow = {
  name: string;
  email: string;
  method: PaymentMethod;
  /** Null if the server time isn't known yet. */
  paidAt: Date | null;
  /** The exec's name; null for a membership an imported list activated by itself. */
  recordedBy: string | null;
  year: string;
  /** Anything the treasurer should check, such as a member with no user record. Empty if nothing. */
  note: string;
};

const HEADER = ['Name', 'Email', 'Method', 'Paid at (Toronto)', 'Recorded by', 'Membership year', 'Note'];
/** Excel reads a file with this first as UTF-8, so accented names don't turn into mojibake. */
const BOM = '\uFEFF';

/**
 * One cell, RFC 4180 quoted. A cell that would start a formula in Excel or Sheets (= + - @, tab or CR first)
 * gets a leading apostrophe, so a member who signed up as "=HYPERLINK(...)" can't run anything for the treasurer.
 */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** "YYYY-MM-DD HH:MM" in Toronto time, or empty. */
const when = (at: Date | null) => (at ? `${torontoDate(at)} ${torontoTime(at)}` : '');

/** The treasurer's payment list as CSV text: BOM, header, one CRLF-ended line per payment. */
export function paymentsCsv(rows: PaymentRow[]): string {
  const body = rows.map((r) =>
    [r.name, r.email, r.method, when(r.paidAt), r.recordedBy ?? '', r.year, r.note].map(cell).join(',') + '\r\n',
  );
  return BOM + HEADER.map(cell).join(',') + '\r\n' + body.join('');
}
