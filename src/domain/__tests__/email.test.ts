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
});
