import { describe, expect, it } from 'vitest';
import { formatPeso, startOfToday, timeAgo } from '../lib/format';
import { code128 } from '../lib/code128';

describe('Shared formatting', () => {
  it('starts the business day at Manila midnight, whatever the server time zone', () => {
    expect(startOfToday(new Date('2026-12-15T23:30:00Z')).toISOString()).toBe('2026-12-15T16:00:00.000Z');
    expect(startOfToday(new Date('2026-12-15T15:59:00Z')).toISOString()).toBe('2026-12-14T16:00:00.000Z');
  });
  it('formats money and elapsed time', () => {
    expect(formatPeso(430000)).toBe('₱430,000'); expect(formatPeso(1250.5)).toBe('₱1,250.50');
    const now = Date.now(); expect(timeAgo(new Date(now - 3600000), now)).toBe('1 hour ago'); expect(timeAgo(new Date(now - 50 * 3600000), now)).toBe('2 days ago');
  });
  it('encodes valid Code 128 symbols and rejects unsupported text', () => {
    const widths = code128('PF-TRK-0B6A18C0');
    expect(widths.reduce((sum, width) => sum + width, 0)).toBe((15 + 2) * 11 + 13); // start, data, checksum, stop
    expect(() => code128('é')).toThrow();
  });
});
