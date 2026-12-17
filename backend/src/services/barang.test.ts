import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DB } from '../db/index.js';
import { initDatabase } from '../db/init.js';
import { AppError } from '../lib/errors.js';
import { buatBarang, daftarBarang, saranBarang, ubahBarang } from './barang.js';

// 02-seed.sql: 20 barang (BRG-020 nonaktif); menipis: 002, 005, 007, 009, 015.
let db: DB;
beforeEach(() => {
  db = initDatabase(':memory:');
});
afterEach(() => db.close());

const skus = (items: { sku: string }[]) => items.map((i) => i.sku);

function errorOf(fn: () => unknown): AppError {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(AppError);
    return err as AppError;
  }
  throw new Error('Seharusnya gagal');
}

describe('daftarBarang', () => {
  it('default: barang aktif saja, urut SKU, dengan stok terhitung', () => {
    const items = daftarBarang(db);
    expect(items).toHaveLength(19);
    expect(items[0]).toMatchObject({ sku: 'BRG-001', stock: 18, is_active: true, is_low_stock: false });
    expect(items.at(-1)!.sku).toBe('BRG-019');
  });

  it('filter status, kategori, dan stok menipis', () => {
    expect(skus(daftarBarang(db, { status: 'inactive' }))).toEqual(['BRG-020']);
    expect(daftarBarang(db, { status: 'all' })).toHaveLength(20);
    expect(skus(daftarBarang(db, { category: 'Printer' }))).toEqual(['BRG-017', 'BRG-018']);
    expect(skus(daftarBarang(db, { low_stock: true }))).toEqual(['BRG-002', 'BRG-005', 'BRG-007', 'BRG-009', 'BRG-015']);
  });

  it('pencarian q di SKU atau nama, tanpa membedakan huruf besar-kecil', () => {
    expect(skus(daftarBarang(db, { q: 'pulpen' }))).toEqual(['BRG-001', 'BRG-002']);
    expect(skus(daftarBarang(db, { q: 'brg-01' }))).toHaveLength(10);
  });

  it('karakter % dan _ di q diperlakukan sebagai teks biasa', () => {
    expect(daftarBarang(db, { q: '%' })).toEqual([]);
    expect(daftarBarang(db, { q: '_' })).toEqual([]);
  });

  it('urutan menurun dan berdasarkan stok', () => {
    expect(daftarBarang(db, { sort: '-stock' })[0]).toMatchObject({ sku: 'BRG-010', stock: 200 });
    expect(daftarBarang(db, { sort: 'stock' })[0]).toMatchObject({ sku: 'BRG-009', stock: 0 });
    expect(daftarBarang(db, { sort: '-sku' })[0]!.sku).toBe('BRG-019');
  });

  it('barang tanpa kategori diletakkan di akhir saat diurutkan per kategori', () => {
    buatBarang(db, { sku: 'X-1', name: 'Tanpa kategori' });
    expect(daftarBarang(db, { sort: 'category' }).at(-1)!.sku).toBe('X-1');
    expect(daftarBarang(db, { sort: '-category' }).at(-1)!.sku).toBe('X-1');
  });
});

describe('saranBarang', () => {
  it('nilai unik kategori dan rak, urut alfabet', () => {
    const s = saranBarang(db);
    expect(s.categories).toEqual(['ATK', 'Elektronik', 'Kertas', 'Perlengkapan', 'Printer']);
    expect(s.rack_locations[0]).toBe('R1-A');
    expect(new Set(s.rack_locations).size).toBe(s.rack_locations.length);
  });
});

describe('buatBarang', () => {
  it('membuat barang dengan stok 0 dan default min_stock 0, aktif', () => {
    expect(buatBarang(db, { sku: 'BRG-100', name: 'Spidol', category: 'ATK' })).toMatchObject({
      sku: 'BRG-100',
      category: 'ATK',
      rack_location: null,
      min_stock: 0,
      is_active: true,
      stock: 0,
      is_low_stock: false,
    });
  });

  it('409 untuk SKU yang sudah ada, tanpa membedakan huruf besar-kecil', () => {
    expect(errorOf(() => buatBarang(db, { sku: 'brg-001', name: 'Duplikat' }))).toMatchObject({
      status: 409,
      code: 'SKU_ALREADY_EXISTS',
      message: 'SKU brg-001 sudah dipakai barang lain.',
    });
  });
});

describe('ubahBarang', () => {
  it('mengubah hanya field yang dikirim dan memperbarui updated_at', () => {
    const before = daftarBarang(db, { q: 'BRG-003' })[0]!;
    const after = ubahBarang(db, 3, { rack_location: 'R9-Z' });
    expect(after).toMatchObject({ sku: 'BRG-003', name: before.name, rack_location: 'R9-Z', stock: before.stock });
    expect(after.updated_at > before.updated_at).toBe(true);
  });

  it('menonaktifkan barang (US-04): stok tetap, tidak lagi ditandai menipis', () => {
    const item = ubahBarang(db, 2, { is_active: false });
    expect(item).toMatchObject({ is_active: false, stock: 8, is_low_stock: false });
    expect(skus(daftarBarang(db))).not.toContain('BRG-002');
  });

  it('boleh menyimpan SKU sendiri dengan huruf berbeda, tapi tidak SKU barang lain', () => {
    expect(ubahBarang(db, 1, { sku: 'brg-001' }).sku).toBe('brg-001');
    expect(errorOf(() => ubahBarang(db, 2, { sku: 'BRG-003' })).code).toBe('SKU_ALREADY_EXISTS');
  });

  it('body kosong tidak mengubah apa pun', () => {
    const before = ubahBarang(db, 1, {});
    expect(ubahBarang(db, 1, {})).toEqual(before);
  });

  it('404 untuk barang yang tidak ada', () => {
    expect(errorOf(() => ubahBarang(db, 999, { name: 'X' })).status).toBe(404);
  });
});
