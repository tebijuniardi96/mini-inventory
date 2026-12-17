import type { Express } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import type { DB } from '../db/index.js';
import { initDatabase } from '../db/init.js';
import type { Authenticate } from '../lib/auth.js';
import { todayIn } from '../lib/dates.js';

const loggedIn: Authenticate = (_req, res, next) => {
  res.locals.user = { id: 1, username: 'admin' };
  next();
};

let db: DB;
let app: Express;
beforeEach(() => {
  db = initDatabase(':memory:');
  app = createApp({ db, authenticate: loggedIn });
});
afterEach(() => db.close());

/** Ambil body mentah (byte) agar BOM tidak hilang saat di-decode. */
const getRaw = (url: string, target: Express = app) =>
  request(target)
    .get(url)
    .buffer(true)
    .parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });

const lines = (body: Buffer) => body.toString('utf8').replace(/^﻿/, '').split('\r\n').slice(0, -1);

describe('GET /api/items/export.csv', () => {
  it('header unduhan, UTF-8 dengan BOM, pemisah ; dan kolom sesuai kontrak', async () => {
    const res = await getRaw('/api/items/export.csv');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toBe(`attachment; filename="stok-${todayIn()}.csv"`);
    expect([...(res.body as Buffer).subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);

    const rows = lines(res.body);
    expect(rows[0]).toBe('sku;name;category;rack_location;stock;min_stock;is_low_stock;is_active');
    expect(rows[1]).toBe('BRG-001;Pulpen Hitam;ATK;R1-A;18;10;tidak;ya');
    expect(rows[2]).toBe('BRG-002;Pulpen Biru;ATK;R1-A;8;10;ya;ya');
    expect(rows).toHaveLength(1 + 19); // header + barang aktif (default status=active)
  });

  it('mengikuti filter GET /items dan delimiter=comma', async () => {
    const rows = lines((await getRaw('/api/items/export.csv?low_stock=true&sort=-stock&delimiter=comma')).body);
    expect(rows[0]).toBe('sku,name,category,rack_location,stock,min_stock,is_low_stock,is_active');
    expect(rows.slice(1).map((r) => r.split(',')[0])).toEqual(['BRG-007', 'BRG-002', 'BRG-005', 'BRG-015', 'BRG-009']);
    expect(lines((await getRaw('/api/items/export.csv?status=all')).body)).toHaveLength(1 + 20);
  });

  it('null → sel kosong; nilai berbahaya dinetralkan dan dikutip bila perlu', async () => {
    db.prepare(`INSERT INTO items (sku, name, category) VALUES ('=CMD', 'Nama; dengan "kutip"', NULL)`).run();
    const rows = lines((await getRaw('/api/items/export.csv?q=CMD')).body);
    expect(rows[1]).toBe(`'=CMD;"Nama; dengan ""kutip""";;;0;0;tidak;ya`);
  });

  it('422 untuk delimiter atau filter tidak dikenal', async () => {
    for (const qs of ['delimiter=tab', 'status=semua']) {
      const res = await request(app).get(`/api/items/export.csv?${qs}`);
      expect(res.status, qs).toBe(422);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('wajib login', async () => {
    expect((await request(createApp({ db })).get('/api/items/export.csv')).status).toBe(401);
  });
});

describe('GET /api/transactions/export.csv', () => {
  it('semua baris tanpa pagination, kolom sesuai kontrak, qty_delta negatif tetap angka', async () => {
    const res = await getRaw('/api/transactions/export.csv?page=2&page_size=5');
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toBe(`attachment; filename="transaksi-${todayIn()}.csv"`);
    const rows = lines(res.body);
    expect(rows[0]).toBe('trx_date;sku;name;type;quantity;qty_delta;note;created_at');
    expect(rows).toHaveLength(1 + 35); // page/page_size diabaikan
    expect(rows[1]).toBe('2026-12-16;BRG-015;Stapler Kecil;OUT;3;-3;Terjual;2026-12-16T03:00:00.000Z');
  });

  it('mengikuti filter GET /transactions', async () => {
    const rows = lines((await getRaw('/api/transactions/export.csv?item_id=2&sort=trx_date')).body);
    expect(rows.slice(1)).toEqual([
      '2026-12-01;BRG-002;Pulpen Biru;ADJUST;36;36;Stok awal;2026-12-01T02:00:00.000Z',
      '2026-12-09;BRG-002;Pulpen Biru;OUT;28;-28;Terjual;2026-12-09T03:00:00.000Z',
    ]);
    expect(lines((await getRaw('/api/transactions/export.csv?type=IN')).body)).toHaveLength(1 + 3);
  });

  it('note berisi formula dinetralkan', async () => {
    db.prepare(
      `INSERT INTO stock_transactions (item_id, user_id, type, qty_delta, trx_date, note) VALUES (1, 1, 'IN', 1, '2026-12-17', '@SUM(1+1)')`,
    ).run();
    const rows = lines((await getRaw('/api/transactions/export.csv?from=2026-12-17')).body);
    expect(rows[1]).toContain(";'@SUM(1+1);");
  });

  it('422 untuk filter tidak valid; tidak bentrok dengan GET /:id', async () => {
    expect((await request(app).get('/api/transactions/export.csv?from=2026-12-10&to=2026-12-01')).status).toBe(422);
    expect((await request(app).get('/api/transactions/export.csv?delimiter=pipe')).status).toBe(422);
    expect((await request(app).get('/api/transactions/1')).status).toBe(200);
  });

  it('wajib login', async () => {
    expect((await request(createApp({ db })).get('/api/transactions/export.csv')).status).toBe(401);
  });
});
