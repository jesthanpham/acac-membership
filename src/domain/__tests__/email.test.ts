import { isEmail, normalizeEmail } from '../email';

describe('email', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail('  Jo@CMail.Carleton.ca ')).toBe('jo@cmail.carleton.ca');
  });
  it('validates', () => {
    expect(isEmail('nope')).toBe(false);
    expect(isEmail('a b@c.d')).toBe(false);
    expect(isEmail('jo@cmail.carleton.ca')).toBe(true);
  });
  it('rejects a slash anywhere (emails are Firestore doc ids for the imported list)', () => {
    expect(isEmail('a/b@x.ca')).toBe(false);
    expect(isEmail('ab@x/y.ca')).toBe(false);
    expect(isEmail('ab@x.c/a')).toBe(false);
  });
  it('rejects any whitespace, including tabs and newlines', () => {
    expect(isEmail('ab@x.ca ')).toBe(false);
    expect(isEmail('a\tb@x.ca')).toBe(false);
    expect(isEmail('ab@x.ca\nzz@y.ca')).toBe(false);
  });
  it.each(['.', '..', '__a@x.ca__', `${'a'.repeat(1500)}@x.ca`, 'a@x..ca', 'a@x.ca.', 'mailto:a@x.ca', 'a@x.ca;b', '<a@x.ca>'])(
    'rejects %s, which is no address or not allowed as a doc id',
    (s) => {
      expect(isEmail(s)).toBe(false);
    },
  );
  it.each(["o'neil+acac@cmail.carleton.ca", '__a@x.ca', 'a.b-c_d@sub.x-y.co.uk'])('accepts %s', (s) => {
    expect(isEmail(s)).toBe(true);
  });
});
