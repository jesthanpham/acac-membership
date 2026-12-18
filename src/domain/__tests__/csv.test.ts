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
  describe('unclosed quotes', () => {
    const unclosed = (line: number) => ({
      line,
      message: 'Unclosed quote ("). This line and everything after it was not read. Fix the quote and load the list again',
    });
    it('reports where the quote starts and keeps only the rows before it', () => {
      const r = parseMemberCsv('name,email\nAl,a@x.ca\n"Bo,b@x.ca\nCy,c@x.ca\nDi,d@x.ca\n');
      expect(r.rows).toEqual([{ name: 'Al', email: 'a@x.ca' }]);
      expect(r.errors).toEqual([unclosed(3)]);
    });
    it('points at the real line when a later quoted name seems to close it', () => {
      const r = parseMemberCsv('name,email\nAl,a@x.ca\n"Bo,b@x.ca\n"Wu, Cy",c@x.ca\nDi,d@x.ca');
      expect(r.rows).toEqual([{ name: 'Al', email: 'a@x.ca' }]);
      expect(r.errors).toEqual([unclosed(3)]);
    });
    it('does not import rows swallowed into a name by a later stray quote', () => {
      const r = parseMemberCsv('name,email\n"Al,a@x.ca\nBo,b@x.ca\nCy",c@x.ca\nDi,d@x.ca');
      expect(r.rows).toEqual([]);
      expect(r.errors).toEqual([unclosed(2)]);
    });
    it('reports the line of the quote, not the start of a multi-line row', () => {
      const r = parseMemberCsv('name,email,note\r\n"Al\r\nLee",a@x.ca,"oops\r\nBo,b@x.ca,\r\n');
      expect(r).toEqual({ rows: [], errors: [unclosed(3)] });
    });
    it('reports it when the quote is on the last row or in the header', () => {
      expect(parseMemberCsv('name,email\nAl,"a@x.ca')).toEqual({ rows: [], errors: [unclosed(2)] });
      expect(parseMemberCsv('"name,email\nAl,a@x.ca')).toEqual({ rows: [], errors: [unclosed(1)] });
    });
    it('still reads a closed multi-line field with spaces after the quote, and nicknames in quotes', () => {
      const r = parseMemberCsv('name,email\n"Al\nLee" ,a@x.ca\nBob "B" Wu,b@x.ca');
      expect(r.errors).toEqual([]);
      expect(r.rows.map((x) => x.email)).toEqual(['a@x.ca', 'b@x.ca']);
    });
  });
  it('treats empty input as no email column', () => {
    expect(parseMemberCsv('')).toEqual({ rows: [], errors: [{ line: 1, message: 'No email column' }] });
  });
  it('handles short rows', () => {
    const r = parseMemberCsv('name,email\nAl');
    expect(r.errors).toEqual([{ line: 2, message: 'Not a valid email' }]);
  });
});
