import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DB } from '../db/index.js';
import { initDatabase } from '../db/init.js';
import { daftarTransaksi, ringkasanDashboard } from './riwayat.js';
import { buatTransaksi } from './transaksi.js';

// 02-seed.sql: 35 transaksi (19 ADJUST stok awal, 3 IN, 13 OUT), 1–16 Des 2026.
let db: DB;
beforeEach(() => {
  db = initDatabase(':memory:');
});
afterEach(() => db.close());

describe('daftarTransaksi', () => {
  it('default: urut trx_date terbaru, 50 per halaman, dengan total', () => {
    const { data, meta } = daftarTransaksi(db);
    expect(meta).toEqual({ page: 1, page_size: 50, total: 35 });
    expect(data).toHaveLength(35);
    expect(data[0]).toEqual({
      id: 35,
      item: { id: 15, sku: 'BRG-015', name: 'Stapler Kecil' },
      type: 'OUT',
      quantity: 3,
      qty_delta: -3,
      trx_date: '2026-12-16',
      note: 'Terjual',
      created_at: '2026-12-16T03:00:00.000Z',
    });
  });

  it('pagination: halaman terakhir berisi sisa baris', () => {
    const p4 = daftarTransaksi(db, { page: 4, page_size: 10 });
    expect(p4.meta).toEqual({ page: 4, page_size: 10, total: 35 });
    expect(p4.data).toHaveLength(5);
    expect(daftarTransaksi(db, { page: 5, page_size: 10 }).data).toEqual([]);
  });

  it('halaman tidak tumpang tindih dan stabil walau banyak tanggal sama', () => {
    const ids = [1, 2, 3, 4].flatMap((page) => daftarTransaksi(db, { page, page_size: 10 }).data.map((t) => t.id));
    expect(new Set(ids).size).toBe(35);
  });

  it('filter barang, jenis, dan rentang tanggal (inklusif)', () => {
    expect(daftarTransaksi(db, { item_id: 2 }).data.map((t) => t.type)).toEqual(['OUT', 'ADJUST']);
    expect(daftarTransaksi(db, { type: ['IN'] }).meta.total).toBe(3);
    expect(daftarTransaksi(db, { type: ['IN', 'OUT'] }).meta.total).toBe(16);
    const range = daftarTransaksi(db, { from: '2026-12-10', to: '2026-12-12' });
    expect(range.meta.total).toBe(5);
    expect(range.data.every((t) => t.trx_date >= '2026-12-10' && t.trx_date <= '2026-12-12')).toBe(true);
  });

  it('urutan trx_date naik memakai id sebagai pengurut kedua', () => {
    const { data } = daftarTransaksi(db, { sort: 'trx_date', page_size: 3 });
    expect(data.map((t) => [t.trx_date, t.id])).toEqual([
      ['2026-12-01', 1],
      ['2026-12-01', 2],
      ['2026-12-01', 3],
    ]);
  });

  it('-created_at menampilkan yang terakhir dicatat, termasuk transaksi bertanggal mundur', () => {
    const { transaction } = buatTransaksi(db, { item_id: 1, type: 'IN', quantity: 1, trx_date: '2026-12-02', user_id: 1 }, { today: '2026-12-17' });
    expect(daftarTransaksi(db, { sort: '-created_at' }).data[0]!.id).toBe(transaction.id);
    expect(daftarTransaksi(db).data[0]!.id).not.toBe(transaction.id); // default tetap menurut trx_date
  });
});

describe('ringkasanDashboard', () => {
  it('menghitung barang aktif, barang aktif menipis, dan 10 transaksi terakhir dicatat', () => {
    const dash = ringkasanDashboard(db);
    expect(dash.active_items).toBe(19);
    expect(dash.low_stock_items).toBe(5);
    expect(dash.recent_transactions).toHaveLength(10);
    expect(dash.recent_transactions.map((t) => t.created_at)).toEqual(
      [...dash.recent_transactions.map((t) => t.created_at)].sort().reverse(),
    );
    expect(dash.recent_transactions[0]!.item.sku).toBe('BRG-015');
  });

  it('barang nonaktif tidak dihitung, dan database kosong menghasilkan 0', () => {
    db.prepare(`UPDATE items SET is_active = 0 WHERE sku = 'BRG-002'`).run();
    expect(ringkasanDashboard(db)).toMatchObject({ active_items: 18, low_stock_items: 4 });

    const empty = initDatabase(':memory:', { seed: false });
    expect(ringkasanDashboard(empty)).toEqual({ active_items: 0, low_stock_items: 0, recent_transactions: [] });
    empty.close();
  });
});
