import { paymentsCsv, type PaymentRow } from '../paymentsCsv';

const BOM = '\uFEFF';
const HEADER = 'Name,Email,Method,Paid at (Toronto),Recorded by,Claimed at (Toronto),Membership year,Voided,Note,Member no.';
const row = (over: Partial<PaymentRow> = {}): PaymentRow => ({
  name: 'Ann Lee',
  email: 'ann@x.com',
  method: 'cash',
  paidAt: new Date('2026-10-05T18:30:00Z'),
  recordedBy: 'Exec One',
  year: '2026-27',
  note: '',
  ...over,
});
const lines = (csv: string) => csv.slice(BOM.length).split('\r\n');

describe('paymentsCsv', () => {
  it('starts with a UTF-8 byte order mark so Excel reads accents, and uses CRLF with a header', () => {
    const csv = paymentsCsv([row()]);
    expect(csv.startsWith(BOM + HEADER + '\r\n')).toBe(true);
    expect(lines(csv)).toEqual([HEADER, 'Ann Lee,ann@x.com,cash,2026-10-05 14:30,Exec One,,2026-27,,,', '']);
  });

  it('writes only the header for no rows', () => {
    expect(paymentsCsv([])).toBe(BOM + HEADER + '\r\n');
  });

  it('keeps accented names as they are', () => {
    expect(lines(paymentsCsv([row({ name: 'Renée Müller-Ōkawa' })]))[1]).toMatch(/^Renée Müller-Ōkawa,/);
  });

  it('shows paid-at in Toronto time on both sides of daylight saving', () => {
    const at = (iso: string) => lines(paymentsCsv([row({ paidAt: new Date(iso) })]))[1].split(',')[3];
    expect(at('2026-07-01T03:59:00Z')).toBe('2026-06-30 23:59'); // EDT, UTC-4
    expect(at('2026-12-01T04:59:00Z')).toBe('2026-11-30 23:59'); // EST, UTC-5
    expect(at('2026-12-01T05:00:00Z')).toBe('2026-12-01 00:00');
  });

  it('leaves paid-at and recorded-by empty when unknown (imported rows)', () => {
    const out = lines(paymentsCsv([row({ method: 'imported', recordedBy: null, paidAt: null })]))[1];
    expect(out).toBe('Ann Lee,ann@x.com,imported,,,,2026-27,,,');
  });

  it('quotes commas, quotes and line breaks, doubling inner quotes', () => {
    const csv = paymentsCsv([row({ name: 'Lee, "Ann"', email: 'a@x.com', note: 'line1\nline2' })]);
    expect(csv).toContain('"Lee, ""Ann""",a@x.com');
    expect(csv).toContain('"line1\nline2"');
  });

  it.each(['=', '+', '-', '@', '\t', '\r'])('neutralises a cell that starts with %j', (lead) => {
    const csv = paymentsCsv([row({ name: `${lead}HYPERLINK("http://evil")`, recordedBy: `${lead}cmd` })]);
    const body = csv.slice(BOM.length + HEADER.length + 2);
    expect(body.startsWith(`"'${lead}HYPERLINK`) || body.startsWith(`'${lead}HYPERLINK`)).toBe(true);
    expect(body).toContain(`'${lead}cmd`);
  });

  it('does not touch a dash or equals sign in the middle of a cell', () => {
    expect(lines(paymentsCsv([row({ name: 'Jean-Luc a=b' })]))[1]).toMatch(/^Jean-Luc a=b,/);
  });

  it('neutralises an email that starts with a plus', () => {
    expect(lines(paymentsCsv([row({ email: '+1@x.com' })]))[1]).toMatch(/^Ann Lee,'\+1@x\.com,/);
  });

  it('puts the date of an imported row under Claimed at, since it is not when they paid', () => {
    const out = lines(paymentsCsv([row({ method: 'imported', recordedBy: 'Exec One' })]))[1];
    expect(out).toBe('Ann Lee,ann@x.com,imported,,Exec One,2026-10-05 14:30,2026-27,,,');
  });

  it('marks people on the imported list who have not signed up', () => {
    const out = lines(paymentsCsv([row({ method: 'imported', recordedBy: null, paidAt: null, notSignedUp: true })]))[1];
    expect(out).toBe('Ann Lee,ann@x.com,"Imported, not signed up",,,,2026-27,,,');
  });

  it('ends with the member number', () => {
    expect(lines(paymentsCsv([row({ memberNo: 142 })]))[1]).toMatch(/,2026-27,,,0142$/);
  });

  it('shows an undone payment with when and by whom', () => {
    const out = (voided: PaymentRow['voided']) => lines(paymentsCsv([row({ voided })]))[1];
    expect(out({ at: new Date('2026-10-06T14:00:00Z'), by: 'Exec Two' })).toBe(
      'Ann Lee,ann@x.com,cash,2026-10-05 14:30,Exec One,,2026-27,"Yes, 2026-10-06 10:00 by Exec Two",,',
    );
    expect(out({ at: null, by: null })).toMatch(/,2026-27,Yes,,$/);
  });
});
