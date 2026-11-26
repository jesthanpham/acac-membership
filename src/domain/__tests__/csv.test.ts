import { parseMemberCsv } from '../csv';

describe('parseMemberCsv', () => {
  it('handles a BOM, extra columns and lowercases the email', () => {
    const r = parseMemberCsv('﻿Name,Email,Phone\nJo,JO@x.ca,123');
    expect(r.rows).toEqual([{ name: 'Jo', email: 'jo@x.ca' }]);
    expect(r.errors).toEqual([]);
  });
  it('handles CRLF and matches headers case-insensitively and trimmed', () => {
    const r = parseMemberCsv(' EMAIL , name \r\na@x.ca,Al\r\nb@x.ca,Bo\r\n');
    expect(r.rows).toEqual([{ name: 'Al', email: 'a@x.ca' }, { name: 'Bo', email: 'b@x.ca' }]);
  });
  it('skips blank lines but keeps physical line numbers', () => {
    const r = parseMemberCsv('name,email\n\nAl,a@x.ca\n   \nBo,nope\n');
    expect(r.rows).toEqual([{ name: 'Al', email: 'a@x.ca' }]);
    expect(r.errors).toEqual([{ line: 5, message: 'Not a valid email' }]);
  });
  it('keeps the first duplicate and errors on the later line', () => {
    const r = parseMemberCsv('name,email\nAl,a@x.ca\nAl Again,A@X.ca');
    expect(r.rows).toEqual([{ name: 'Al', email: 'a@x.ca' }]);
    expect(r.errors).toEqual([{ line: 3, message: 'Duplicate email (first seen on line 2)' }]);
  });
  it('reports an invalid email on its line', () => {
    const r = parseMemberCsv('name,email\nAl,not-an-email');
    expect(r.rows).toEqual([]);
    expect(r.errors).toEqual([{ line: 2, message: 'Not a valid email' }]);
  });
  it('reports a missing name', () => {
    const r = parseMemberCsv('name,email\n  ,a@x.ca');
    expect(r.errors).toEqual([{ line: 2, message: 'Missing name' }]);
    expect(r.rows).toEqual([]);
  });
  it('reports a missing email column or name column once', () => {
    expect(parseMemberCsv('name,phone\nAl,1')).toEqual({ rows: [], errors: [{ line: 1, message: 'No email column' }] });
    expect(parseMemberCsv('email,phone\na@x.ca,1')).toEqual({ rows: [], errors: [{ line: 1, message: 'No name column' }] });
  });
  it('parses quoted fields with commas, escaped quotes and embedded newlines', () => {
    const r = parseMemberCsv('name,email\n"Wu, Alice",a@x.ca\n"Bob ""B"" Lee",b@x.ca\n"Multi\nLine",c@x.ca\nZed,nope');
    expect(r.rows).toEqual([
      { name: 'Wu, Alice', email: 'a@x.ca' },
      { name: 'Bob "B" Lee', email: 'b@x.ca' },
      { name: 'Multi\nLine', email: 'c@x.ca' },
    ]);
    expect(r.errors).toEqual([{ line: 6, message: 'Not a valid email' }]);
  });
  it('treats empty input as no email column', () => {
    expect(parseMemberCsv('')).toEqual({ rows: [], errors: [{ line: 1, message: 'No email column' }] });
  });
  it('handles short rows', () => {
    const r = parseMemberCsv('name,email\nAl');
    expect(r.errors).toEqual([{ line: 2, message: 'Not a valid email' }]);
  });
});
