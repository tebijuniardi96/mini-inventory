import { describe, expect, it } from 'vitest';
import { isValidDate, todayIn } from './dates.js';

describe('todayIn', () => {
  it('memakai tanggal lokal toko, bukan UTC', () => {
    // 17:30 UTC tanggal 16 = 00:30 WIB tanggal 17.
    const now = new Date('2026-12-16T17:30:00Z');
    expect(todayIn('Asia/Jakarta', now)).toBe('2026-12-17');
    expect(todayIn('UTC', now)).toBe('2026-12-16');
  });
});

describe('isValidDate', () => {
  it.each([
    ['2026-12-17', true],
    ['2024-02-29', true],
    ['2026-02-30', false],
    ['17/12/2026', false],
    ['2026-1-7', false],
  ])('%s → %s', (value, expected) => {
    expect(isValidDate(value)).toBe(expected);
  });
});
