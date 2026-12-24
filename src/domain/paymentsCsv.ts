import type { PaymentMethod } from '../types';
import { formatMemberNo } from './memberNo';
import { torontoDate, torontoTime } from './torontoTime';

export type PaymentRow = {
  name: string;
  email: string;
  method: PaymentMethod;
  /** When it was paid; for an imported row, when it was claimed. Null if there is no such date. */
  paidAt: Date | null;
  /** The exec's name; null if nobody is on record. */
  recordedBy: string | null;
  year: string;
  memberNo?: number | null;
  /** Anything the treasurer should check, such as a member with no user record. Empty if nothing. */
  note: string;
  /** On the imported paid list, but no account has claimed it. */
  notSignedUp?: boolean;
  /** Set if the payment was undone. */
  voided?: { at: Date | null; by: string | null } | null;
};

export const NOT_SIGNED_UP = 'Imported, not signed up';

const HEADER = [
  'Name', 'Email', 'Method', 'Paid at (Toronto)', 'Recorded by', 'Claimed at (Toronto)', 'Membership year', 'Voided', 'Note', 'Member no.',
];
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

/** "Yes, 2026-10-05 14:30 by Exec One", or empty for a payment that still counts. */
function voidedCell(v: PaymentRow['voided']): string {
  if (!v) return '';
  return `Yes${v.at ? `, ${when(v.at)}` : ''}${v.by ? ` by ${v.by}` : ''}`;
}

/** The treasurer's payment list as CSV text: BOM, header, one CRLF-ended line per payment. */
export function paymentsCsv(rows: PaymentRow[]): string {
  const body = rows.map((r) => {
    // The day somebody claimed an imported payment is not the day they paid.
    const imported = r.method === 'imported';
    return [
      r.name, r.email, r.notSignedUp ? NOT_SIGNED_UP : r.method, imported ? '' : when(r.paidAt), r.recordedBy ?? '',
      imported ? when(r.paidAt) : '', r.year, voidedCell(r.voided), r.note, formatMemberNo(r.memberNo) ?? '',
    ].map(cell).join(',') + '\r\n';
  });
  return BOM + HEADER.map(cell).join(',') + '\r\n' + body.join('');
}
