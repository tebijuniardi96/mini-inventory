import type { Response } from 'express';
import { z } from 'zod';

/** Format CSV ekspor: docs/api-contract.md §3.5. */

export const DELIMITERS = { semicolon: ';', comma: ',' } as const;
export type DelimiterName = keyof typeof DELIMITERS;

/** Query `delimiter` (default semicolon) → karakter pemisah. Field lain di query dibiarkan. */
export const delimiterQuerySchema = z.object({
  delimiter: z
    .enum(['semicolon', 'comma'], { error: 'Pemisah harus semicolon atau comma.' })
    .default('semicolon')
    .transform((name) => DELIMITERS[name]),
});

export const BOM = '﻿';
const EOL = '\r\n';

/** Awalan yang membuat Excel/Sheets mengeksekusi isi sel sebagai formula. */
const FORMULA_START = /^[=+\-@\t\r]/;

export interface CsvColumn<T> {
  header: string;
  value: (row: T) => string | number | boolean | null | undefined;
  /** Kolom angka tidak diberi awalan `'` (mis. qty_delta = -3 tetap angka). */
  numeric?: boolean;
}

/** Satu sel: null → kosong, boolean → ya/tidak, cegah formula injection, lalu kutip bila perlu. */
export function formatCell(raw: string | number | boolean | null | undefined, delimiter: string, numeric = false): string {
  if (raw === null || raw === undefined) return '';
  let text = typeof raw === 'boolean' ? (raw ? 'ya' : 'tidak') : String(raw);
  if (!numeric && FORMULA_START.test(text)) text = `'${text}`;
  return text.includes(delimiter) || /["\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Seluruh isi CSV (dengan BOM), satu baris header lalu satu baris per data. */
export function toCsv<T>(columns: CsvColumn<T>[], rows: T[], delimiter: string): string {
  const line = (cells: string[]) => cells.join(delimiter) + EOL;
  const header = line(columns.map((c) => formatCell(c.header, delimiter)));
  const body = rows.map((row) => line(columns.map((c) => formatCell(c.value(row), delimiter, c.numeric)))).join('');
  return BOM + header + body;
}

/**
 * Kirim CSV sebagai unduhan dengan header sesuai kontrak.
 * `filename` dibuat server (mis. stok-2026-12-17.csv), hanya huruf/angka/titik/strip.
 */
export function sendCsv(res: Response, filename: string, content: string): void {
  if (!/^[\w.-]+$/.test(filename)) throw new Error(`Nama file CSV tidak aman: ${filename}`);
  res
    .status(200)
    .type('text/csv; charset=utf-8')
    // Ditulis manual: res.attachment() di Express 5 tidak memberi tanda kutip, sedangkan kontrak memakainya.
    .set('Content-Disposition', `attachment; filename="${filename}"`)
    .send(content);
}
