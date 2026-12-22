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

  describe('real exports', () => {
    const ann = { name: 'Ann Lee', email: 'ann@x.ca' };
    it('reads a Google Forms export', () => {
      const r = parseMemberCsv(
        '"Timestamp","Email Address","Full Name","Student number","Can we email you about events?"\r\n' +
          '"2026/09/08 2:14:07 PM EST","Ann@x.ca","Ann Lee","101234567","Yes, please"\r\n' +
          '"2026/09/08 2:15:40 PM EST","bo@x.ca","Wu, Bo","101234568","No"',
      );
      expect(r).toEqual({ rows: [ann, { name: 'Wu, Bo', email: 'bo@x.ca' }], errors: [] });
    });
    it('takes the email column that holds addresses, not a question that mentions email', () => {
      const r = parseMemberCsv('Timestamp,Can we email you?,Your email please,Your name\n1,Yes,ann@x.ca,Ann Lee');
      expect(r).toEqual({ rows: [ann], errors: [] });
    });
    it('reads an Excel export with semicolons, first and last names and empty rows at the end', () => {
      const r = parseMemberCsv('\uFEFFFirst Name;Last Name;E-mail;Paid\r\nAnn;Lee;ann@x.ca;10,00\r\nCher;;cher@x.ca;10,00\r\n;;;\r\n;;;\r\n');
      expect(r).toEqual({ rows: [ann, { name: 'Cher', email: 'cher@x.ca' }], errors: [] });
    });
    it('reads cells pasted from a spreadsheet, separated by tabs', () => {
      expect(parseMemberCsv('Name\tEmail\n"Ann\nLee"\tann@x.ca\nBo, Jr\tbo@x.ca')).toEqual({
        rows: [{ name: 'Ann\nLee', email: 'ann@x.ca' }, { name: 'Bo, Jr', email: 'bo@x.ca' }], errors: [],
      });
    });
    it('does not take the username column, or an emergency contact, for the member name', () => {
      expect(parseMemberCsv('Username,Emergency contact name,Email,Name (first and last)\nal99,Mum,ann@x.ca,Ann Lee').rows).toEqual([ann]);
      expect(parseMemberCsv('First name,Last name,Email,Emergency contact full name\nAnn,Lee,ann@x.ca,Mum Lee').rows).toEqual([ann]);
      expect(parseMemberCsv('Email,Emergency contact full name\nann@x.ca,Mum Lee').errors).toEqual([{ line: 1, message: 'No name column' }]);
      expect(parseMemberCsv('Username,Email\nal99,ann@x.ca').errors).toEqual([{ line: 1, message: 'No name column' }]);
    });
    it('takes "Username" for the email only when it holds emails, as older Google Forms do', () => {
      expect(parseMemberCsv('Timestamp,Username,Name\n1,Ann@x.ca,Ann Lee')).toEqual({ rows: [ann], errors: [] });
      expect(parseMemberCsv('Timestamp,Username,Name,Can we email you?\n1,ann@x.ca,Ann Lee,Yes')).toEqual({ rows: [ann], errors: [] });
      expect(parseMemberCsv('Username,Name\nal99,Ann Lee').errors).toEqual([{ line: 1, message: 'No email column' }]);
    });
    it('cleans up invisible characters, mailto: and a trailing dot', () => {
      const r = parseMemberCsv('name,email\u200B\n\u200BAnn\u00A0Lee,\u00A0mailto:ann@x.ca\u200B\nAnn Lee,ann@x.ca.\n');
      expect(r.rows).toEqual([ann]);
      expect(r.errors).toEqual([{ line: 3, message: 'Duplicate email (first seen on line 2)' }]);
    });
    it('treats a quote inside a cell as a plain character', () => {
      const r = parseMemberCsv('name,email\nBob "B" Wu,b@x.ca\nAnn 5\'2" Lee,ann@x.ca');
      expect(r).toEqual({ rows: [{ name: 'Bob "B" Wu', email: 'b@x.ca' }, { name: 'Ann 5\'2" Lee', email: 'ann@x.ca' }], errors: [] });
    });
    it('rejects an address that could not be stored', () => {
      expect(parseMemberCsv('name,email\nAl,a/b@x.ca\nBo,__b@x.ca__').errors.map((e) => e.line)).toEqual([2, 3]);
    });
  });
});
