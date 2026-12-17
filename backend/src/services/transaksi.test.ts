import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DB } from '../db/index.js';
import { initDatabase } from '../db/init.js';
import { AppError } from '../lib/errors.js';
import { buatTransaksi, type BuatTransaksiInput } from './transaksi.js';

// Data dari 02-seed.sql: BRG-001 (id 1) stok 18; BRG-009 (id 9) stok 0;
// BRG-019 (id 19) masuk 24 pada 12-03 lalu keluar 10 pada 12-11 → stok 14; BRG-020 (id 20) nonaktif.
const TODAY = '2026-12-17';
let db: DB;
beforeEach(() => {
  db = initDatabase(':memory:');
});
afterEach(() => db.close());

const buat = (input: Partial<BuatTransaksiInput>) =>
  buatTransaksi(db, { item_id: 1, type: 'IN', quantity: 1, user_id: 1, ...input }, { today: TODAY });

const stok = (id: number) => (db.prepare(`SELECT stock FROM v_item_stock WHERE id = ?`).get(id) as { stock: number }).stock;
const jumlahTransaksi = () => (db.prepare(`SELECT COUNT(*) AS n FROM stock_transactions`).get() as { n: number }).n;

function errorOf(fn: () => unknown): AppError {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(AppError);
    return err as AppError;
  }
  throw new Error('Seharusnya gagal');
}

describe('buatTransaksi: berhasil', () => {
  it('barang masuk menambah stok dan mengembalikan transaksi + barang terbaru', () => {
    const res = buat({ type: 'IN', quantity: 7, note: ' Kiriman supplier ' });
    expect(res.transaction).toMatchObject({
      type: 'IN',
      quantity: 7,
      qty_delta: 7,
      trx_date: TODAY,
      note: 'Kiriman supplier',
      item: { id: 1, sku: 'BRG-001', name: 'Pulpen Hitam' },
    });
    expect(res.transaction.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);
    expect(res.item).toMatchObject({ id: 1, stock: 25, is_active: true, is_low_stock: false });
    expect(stok(1)).toBe(25);
  });

  it('barang keluar disimpan sebagai qty_delta negatif', () => {
    const res = buat({ type: 'OUT', quantity: 10 });
    expect(res.transaction).toMatchObject({ quantity: 10, qty_delta: -10 });
    expect(res.item).toMatchObject({ stock: 8, is_low_stock: true });
  });

  it('barang keluar persis sebanyak stok membuat stok 0', () => {
    expect(buat({ type: 'OUT', quantity: 18 }).item.stock).toBe(0);
  });

  it('penyesuaian bertanda (minus) dengan alasan', () => {
    const res = buat({ type: 'ADJUST', quantity: -3, note: 'Hasil opname' });
    expect(res.transaction).toMatchObject({ type: 'ADJUST', quantity: 3, qty_delta: -3, note: 'Hasil opname' });
    expect(stok(1)).toBe(15);
  });

  it('transaksi mundur diterima selama saldo di setiap tanggal sesudahnya tetap ≥ 0', () => {
    // BRG-019: saldo 12-05 = 24 → 10 setelah keluar 14; saldo 12-11 = 14 → 0. Masih aman.
    expect(buat({ item_id: 19, type: 'OUT', quantity: 14, trx_date: '2026-12-05' }).item.stock).toBe(0);
  });
});

describe('buatTransaksi: stok tidak cukup', () => {
  it('422 INSUFFICIENT_STOCK dengan detail sesuai kontrak, tanpa menyimpan apa pun', () => {
    const sebelum = jumlahTransaksi();
    const err = errorOf(() => buat({ type: 'OUT', quantity: 19 }));
    expect(err).toMatchObject({
      status: 422,
      code: 'INSUFFICIENT_STOCK',
      message: `Stok BRG-001 tidak cukup pada ${TODAY}: tersedia 18, diminta 19.`,
      details: { item_id: 1, requested: 19, shortfall_date: TODAY, available_on_date: 18 },
    });
    expect(jumlahTransaksi()).toBe(sebelum);
    expect(stok(1)).toBe(18);
  });

  it('menolak transaksi mundur yang membuat saldo lampau minus (contoh ERD)', () => {
    // BRG-019 belum punya stok pada 12-02 (barang baru masuk 12-03).
    const err = errorOf(() => buat({ item_id: 19, type: 'OUT', quantity: 5, trx_date: '2026-12-02' }));
    expect(err.details).toEqual({ item_id: 19, requested: 5, shortfall_date: '2026-12-02', available_on_date: 0 });
  });

  it('menunjuk tanggal pertama yang minus, walau tanggal transaksi sendiri masih cukup', () => {
    // Keluar 15 pada 12-05: saldo 12-05 = 24 - 15 = 9 (cukup), tetapi 12-11 = 14 - 15 = -1.
    const err = errorOf(() => buat({ item_id: 19, type: 'OUT', quantity: 15, trx_date: '2026-12-05' }));
    expect(err.details).toMatchObject({ shortfall_date: '2026-12-11', available_on_date: 14 });
  });

  it('penyesuaian minus ikut aturan yang sama', () => {
    expect(errorOf(() => buat({ item_id: 9, type: 'ADJUST', quantity: -1, note: 'Rusak' })).code).toBe('INSUFFICIENT_STOCK');
  });
});

describe('buatTransaksi: validasi dan aturan barang', () => {
  it('404 jika barang tidak ada', () => {
    expect(errorOf(() => buat({ item_id: 999 }))).toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });

  it('422 ITEM_INACTIVE untuk barang nonaktif', () => {
    expect(errorOf(() => buat({ item_id: 20 }))).toMatchObject({ status: 422, code: 'ITEM_INACTIVE' });
  });

  it.each([
    ['IN nol', { type: 'IN' as const, quantity: 0 }, 'quantity'],
    ['OUT negatif', { type: 'OUT' as const, quantity: -2 }, 'quantity'],
    ['ADJUST nol', { type: 'ADJUST' as const, quantity: 0, note: 'x' }, 'quantity'],
    ['pecahan', { quantity: 1.5 }, 'quantity'],
    ['di atas batas', { quantity: 1_000_001 }, 'quantity'],
    ['ADJUST tanpa alasan', { type: 'ADJUST' as const, quantity: 1, note: '   ' }, 'note'],
    ['tanggal masa depan', { trx_date: '2026-12-18' }, 'trx_date'],
    ['tanggal tidak ada', { trx_date: '2026-02-30' }, 'trx_date'],
    ['format tanggal salah', { trx_date: '17/12/2026' }, 'trx_date'],
    ['keterangan terlalu panjang', { note: 'x'.repeat(256) }, 'note'],
  ])('422 VALIDATION_ERROR: %s', (_label, input, field) => {
    const err = errorOf(() => buat(input));
    expect(err).toMatchObject({ status: 422, code: 'VALIDATION_ERROR' });
    expect(err.details).toEqual([expect.objectContaining({ field })]);
  });
});

describe('buatTransaksi: atomik', () => {
  it('ROLLBACK jika INSERT gagal di tengah transaksi (FK user tidak ada)', () => {
    const sebelum = jumlahTransaksi();
    expect(() => buat({ user_id: 999 })).toThrow(/FOREIGN KEY/);
    expect(jumlahTransaksi()).toBe(sebelum);
    expect(db.inTransaction).toBe(false);
  });

  it('mengambil kunci tulis di awal (BEGIN IMMEDIATE), padanan SELECT … FOR UPDATE', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mini-inventory-')), 'mini_inventory.db');
    initDatabase(file).close();
    const a = new Database(file);
    const b = new Database(file, { timeout: 0 });
    b.pragma('foreign_keys = ON');
    try {
      // Koneksi A sedang menulis (misalnya request lain yang belum selesai).
      a.exec('BEGIN IMMEDIATE');
      a.prepare(`INSERT INTO stock_transactions (item_id, user_id, type, qty_delta, trx_date) VALUES (1, 1, 'OUT', -18, '2026-12-17')`).run();

      // B gagal saat BEGIN, sebelum sempat membaca stok lama (18): tidak ada satu query pun yang dijalankan.
      // Dengan BEGIN biasa (deferred), B sempat SELECT stok lama dan baru gagal saat INSERT.
      const prepare = vi.spyOn(b, 'prepare');
      expect(() => buatTransaksi(b, { item_id: 1, type: 'OUT', quantity: 18, user_id: 1 }, { today: TODAY })).toThrow(
        /database is locked/,
      );
      expect(prepare).not.toHaveBeenCalled();
      prepare.mockRestore();

      a.exec('COMMIT');
      // Setelah A selesai, B melihat stok terbaru (0) dan ditolak dengan benar.
      const err = errorOf(() => buatTransaksi(b, { item_id: 1, type: 'OUT', quantity: 18, user_id: 1 }, { today: TODAY }));
      expect(err.code).toBe('INSUFFICIENT_STOCK');
    } finally {
      a.close();
      b.close();
    }
  });
});
