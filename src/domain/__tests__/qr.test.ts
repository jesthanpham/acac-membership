import { decodeMemberQr, encodeMemberQr } from '../qr';

describe('qr', () => {
  it('round-trips a uid', () => {
    expect(encodeMemberQr('abc123')).toBe('acac:m:abc123');
    expect(decodeMemberQr(encodeMemberQr('abc123'))).toBe('abc123');
  });
  it.each(['https://acac.ca', 'acac:m:', 'WIFI:S:x;;', 'acac:m:a/b', 'acac:m:' + 'a'.repeat(129)])(
    'rejects %s',
    (text) => {
      expect(decodeMemberQr(text)).toBeNull();
    },
  );
  it('accepts a 128-char uid', () => {
    expect(decodeMemberQr('acac:m:' + 'a'.repeat(128))).toBe('a'.repeat(128));
  });
});
