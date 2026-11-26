import { clockOffset, serverNow } from '../clock';

describe('clock', () => {
  it('computes offset using the round-trip midpoint', () => {
    expect(clockOffset(10_000, 1_000, 3_000)).toBe(8_000);
  });
  it('applies the offset to device time', () => {
    expect(serverNow(8_000, 2_000).getTime()).toBe(10_000);
  });
  it('defaults to Date.now()', () => {
    const before = Date.now();
    const t = serverNow(0).getTime();
    expect(t).toBeGreaterThanOrEqual(before);
    expect(t).toBeLessThanOrEqual(Date.now());
  });
});
