import { describe, expect, it } from 'vitest';
import { BOM, delimiterQuerySchema, formatCell, toCsv } from './csv.js';

describe('formatCell', () => {
  it.each([
    ['teks biasa', 'Pulpen Hitam', 'Pulpen Hitam'],
    ['null → kosong', null, ''],
    ['undefined → kosong', undefined, ''],
    ['boolean true', true, 'ya'],
    ['boolean false', false, 'tidak'],
    ['berisi pemisah', 'Buku; tulis', '"Buku; tulis"'],
    ['berisi tanda kutip', 'Map "A4"', '"Map ""A4"""'],
    ['berisi baris baru', 'baris 1\nbaris 2', '"baris 1\nbaris 2"'],
  ])('%s', (_label, raw, expected) => {
    expect(formatCell(raw, ';')).toBe(expected);
  });

  it.each(['=SUM(A1:A9)', '+62812', '-3+cmd', '@SUM(1)', '\t=1', '\r=1'])('mencegah formula injection: %j', (raw) => {
    expect(formatCell(raw, ';').replace(/^"/, '')).toMatch(/^'/);
  });

  it('kolom angka tidak diberi awalan, termasuk angka negatif', () => {
    expect(formatCell(-3, ';', true)).toBe('-3');
    expect(formatCell(0, ';', true)).toBe('0');
  });

  it('pemisah koma juga memicu kutip', () => {
    expect(formatCell('a,b', ',')).toBe('"a,b"');
    expect(formatCell('a,b', ';')).toBe('a,b');
  });
});

describe('toCsv', () => {
  it('BOM + header + baris data, dipisah CRLF', () => {
    const csv = toCsv(
      [
        { header: 'sku', value: (r: { sku: string; n: number }) => r.sku },
        { header: 'n', value: (r) => r.n, numeric: true },
      ],
      [
        { sku: 'A', n: 1 },
        { sku: 'B;C', n: -2 },
      ],
      ';',
    );
    expect(csv).toBe(`${BOM}sku;n\r\nA;1\r\n"B;C";-2\r\n`);
  });

  it('tanpa data hanya berisi header', () => {
    expect(toCsv([{ header: 'sku', value: (r: { sku: string }) => r.sku }], [], ';')).toBe(`${BOM}sku\r\n`);
  });
});

describe('delimiterQuerySchema', () => {
  it('default titik koma; comma → koma; nilai lain ditolak', () => {
    expect(delimiterQuerySchema.parse({}).delimiter).toBe(';');
    expect(delimiterQuerySchema.parse({ delimiter: 'comma', q: 'x' }).delimiter).toBe(',');
    expect(delimiterQuerySchema.safeParse({ delimiter: 'tab' }).success).toBe(false);
  });
});
