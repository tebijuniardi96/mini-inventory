import type { Express } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import type { DB } from '../db/index.js';
import { initDatabase } from '../db/init.js';
import type { Authenticate } from '../lib/auth.js';
import { todayIn } from '../lib/dates.js';

// Data dari 02-seed.sql: BRG-001 (id 1) stok 18, BRG-020 (id 20) nonaktif, user admin (id 1).
const loggedInAs =
  (id: number, username = 'admin'): Authenticate =>
  (_req, res, next) => {
    res.locals.user = { id, username };
    next();
  };

let db: DB;
let app: Express;
beforeEach(() => {
  db = initDatabase(':memory:');
  app = createApp({ db, authenticate: loggedInAs(1) });
});
afterEach(() => db.close());

const post = (body: unknown) => request(app).post('/api/transactions').send(body as object);

describe('POST /api/transactions', () => {
  it('401 UNAUTHENTICATED tanpa login (default app)', async () => {
    const res = await request(createApp({ db })).post('/api/transactions').send({ item_id: 1, type: 'IN', quantity: 1 });
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: { code: 'UNAUTHENTICATED', message: 'Silakan login terlebih dahulu.' } });
  });

  it('201: mencatat barang keluar, header Location, dan stok terbaru', async () => {
    const res = await post({ item_id: 1, type: 'OUT', quantity: 3, trx_date: '2026-12-16', note: 'Terjual' });
    expect(res.status).toBe(201);
    expect(res.headers.location).toBe(`/api/transactions/${res.body.transaction.id}`);
    expect(res.body.transaction).toMatchObject({
      item: { id: 1, sku: 'BRG-001', name: 'Pulpen Hitam' },
      type: 'OUT',
      quantity: 3,
      qty_delta: -3,
      trx_date: '2026-12-16',
      note: 'Terjual',
    });
    expect(res.body.item).toMatchObject({ id: 1, stock: 15, is_active: true, is_low_stock: false });
    // Respons tidak membocorkan user_id (kontrak §2.2).
    expect(res.body.transaction).not.toHaveProperty('user_id');
  });

  it('trx_date default hari ini (waktu lokal toko)', async () => {
    const res = await post({ item_id: 1, type: 'IN', quantity: 2 });
    expect(res.status).toBe(201);
    expect(res.body.transaction.trx_date).toBe(todayIn());
  });

  it('user_id diambil dari sesi, bukan dari body', async () => {
    db.prepare(`INSERT INTO users (id, username, password_hash) VALUES (2, 'kasir', 'x')`).run();
    const asKasir = createApp({ db, authenticate: loggedInAs(2, 'kasir') });
    const res = await request(asKasir).post('/api/transactions').send({ item_id: 1, type: 'IN', quantity: 1, user_id: 1 });
    expect(res.status).toBe(201);
    const row = db.prepare(`SELECT user_id FROM stock_transactions WHERE id = ?`).get(res.body.transaction.id);
    expect(row).toEqual({ user_id: 2 });
  });

  it('422 INSUFFICIENT_STOCK dengan detail sesuai kontrak', async () => {
    const res = await post({ item_id: 1, type: 'OUT', quantity: 19, trx_date: '2026-12-16' });
    expect(res.status).toBe(422);
    expect(res.body).toEqual({
      error: {
        code: 'INSUFFICIENT_STOCK',
        message: 'Stok BRG-001 tidak cukup pada 2026-12-16: tersedia 18, diminta 19.',
        details: { item_id: 1, requested: 19, shortfall_date: '2026-12-16', available_on_date: 18 },
      },
    });
  });

  it('422 ITEM_INACTIVE dan 404 NOT_FOUND', async () => {
    expect((await post({ item_id: 20, type: 'IN', quantity: 1 })).body.error.code).toBe('ITEM_INACTIVE');
    const notFound = await post({ item_id: 999, type: 'IN', quantity: 1 });
    expect(notFound.status).toBe(404);
    expect(notFound.body.error.code).toBe('NOT_FOUND');
  });

  it('422 VALIDATION_ERROR dari Zod: angka berupa string, field hilang, type salah', async () => {
    const res = await post({ quantity: '3', type: 'JUAL' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual(
      expect.arrayContaining([
        { field: 'item_id', message: 'Barang wajib dipilih.' },
        { field: 'type', message: 'Jenis transaksi harus IN, OUT, atau ADJUST.' },
        { field: 'quantity', message: 'Jumlah wajib diisi dengan angka.' },
      ]),
    );
  });

  it('422 VALIDATION_ERROR dari service: ADJUST tanpa alasan', async () => {
    const res = await post({ item_id: 1, type: 'ADJUST', quantity: 2 });
    expect(res.status).toBe(422);
    expect(res.body.error.details).toEqual([{ field: 'note', message: 'Alasan penyesuaian wajib diisi.' }]);
  });

  it('400 BAD_REQUEST jika Content-Type bukan JSON', async () => {
    const res = await request(app).post('/api/transactions').set('Content-Type', 'text/plain').send('item_id=1');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });
});

describe('GET /api/transactions', () => {
  it('200 { data, meta } dengan default kontrak', async () => {
    const res = await request(app).get('/api/transactions');
    expect(res.status).toBe(200);
    expect(res.body.meta).toEqual({ page: 1, page_size: 50, total: 35 });
    expect(res.body.data[0]).toMatchObject({ trx_date: '2026-12-16', item: { sku: 'BRG-015' } });
  });

  it('query string: item_id, type berkoma, from/to, sort, page, page_size', async () => {
    const res = await request(app).get('/api/transactions?type=in,ADJUST&from=2026-12-01&to=2026-12-03&sort=trx_date&page=2&page_size=5');
    expect(res.status).toBe(200);
    expect(res.body.meta).toEqual({ page: 2, page_size: 5, total: 20 });
    expect(res.body.data.every((t: { type: string }) => ['IN', 'ADJUST'].includes(t.type))).toBe(true);
    const item2 = await request(app).get('/api/transactions?item_id=2');
    expect(item2.body.data.map((t: { item: { id: number } }) => t.item.id)).toEqual([2, 2]);
  });

  it('422 untuk query tidak valid', async () => {
    const cases: [string, string][] = [
      ['from=2026-12-10&to=2026-12-01', 'from'],
      ['from=2026-02-30', 'from'],
      ['to=17/12/2026', 'to'],
      ['type=JUAL', 'type'],
      ['page_size=201', 'page_size'],
      ['page=0', 'page'],
      ['item_id=abc', 'item_id'],
      ['sort=harga', 'sort'],
    ];
    for (const [qs, field] of cases) {
      const res = await request(app).get(`/api/transactions?${qs}`);
      expect(res.status, qs).toBe(422);
      expect(res.body.error.details.map((d: { field: string }) => d.field), qs).toContain(field);
    }
  });

  it('wajib login', async () => {
    expect((await request(createApp({ db })).get('/api/transactions')).status).toBe(401);
  });
});

describe('GET /api/transactions/:id', () => {
  it('200 transaksi, 404 untuk id tidak ada atau bukan angka', async () => {
    expect((await request(app).get('/api/transactions/1')).body).toMatchObject({ id: 1, type: 'ADJUST', note: 'Stok awal' });
    for (const id of ['999', 'abc']) {
      const res = await request(app).get(`/api/transactions/${id}`);
      expect(res.status).toBe(404);
      expect(res.body.error.message).toBe('Transaksi tidak ditemukan.');
    }
  });
});

describe('GET /api/dashboard', () => {
  it('ringkasan sesuai kontrak §3.2', async () => {
    const res = await request(app).get('/api/dashboard');
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(['active_items', 'low_stock_items', 'recent_transactions']);
    expect(res.body).toMatchObject({ active_items: 19, low_stock_items: 5 });
    expect(res.body.recent_transactions).toHaveLength(10);
  });

  it('transaksi baru langsung muncul paling atas', async () => {
    const created = await post({ item_id: 1, type: 'IN', quantity: 1, trx_date: '2026-12-02' });
    const res = await request(app).get('/api/dashboard');
    expect(res.body.recent_transactions[0].id).toBe(created.body.transaction.id);
  });

  it('wajib login', async () => {
    expect((await request(createApp({ db })).get('/api/dashboard')).status).toBe(401);
  });
});

describe('PUT / PATCH / DELETE /api/transactions/:id', () => {
  it.each(['put', 'patch', 'delete'] as const)('%s → 405 METHOD_NOT_ALLOWED', async (method) => {
    const req = request(app)[method]('/api/transactions/1');
    const res = method === 'delete' ? await req : await req.send({ qty_delta: 5 });
    expect(res.status).toBe(405);
    expect(res.body).toEqual({
      error: {
        code: 'METHOD_NOT_ALLOWED',
        message: 'Transaksi tidak bisa diubah atau dihapus; catat transaksi ADJUST untuk koreksi.',
      },
    });
  });

  it('tetap wajib login sebelum 405', async () => {
    const res = await request(createApp({ db })).delete('/api/transactions/1');
    expect(res.status).toBe(401);
  });
});
