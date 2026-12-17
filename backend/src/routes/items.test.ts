import type { Express } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import type { DB } from '../db/index.js';
import { initDatabase } from '../db/init.js';
import type { Authenticate } from '../lib/auth.js';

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

describe('auth', () => {
  it('semua endpoint /items wajib login', async () => {
    const anon = createApp({ db });
    for (const res of [
      await request(anon).get('/api/items'),
      await request(anon).get('/api/items/suggestions'),
      await request(anon).get('/api/items/1'),
      await request(anon).post('/api/items').send({ sku: 'A', name: 'B' }),
      await request(anon).patch('/api/items/1').send({ name: 'B' }),
    ]) {
      expect(res.status).toBe(401);
    }
  });
});

describe('GET /api/items', () => {
  it('200 { data } dengan bentuk Item sesuai kontrak', async () => {
    const res = await request(app).get('/api/items');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(19);
    expect(res.body.data[0]).toEqual({
      id: 1,
      sku: 'BRG-001',
      name: 'Pulpen Hitam',
      category: 'ATK',
      rack_location: 'R1-A',
      min_stock: 10,
      is_active: true,
      stock: 18,
      is_low_stock: false,
      created_at: '2026-12-01T01:00:00.000Z',
      updated_at: '2026-12-01T01:00:00.000Z',
    });
  });

  it('query q, category, low_stock, status, sort', async () => {
    const skus = async (qs: string) => (await request(app).get(`/api/items?${qs}`)).body.data.map((i: { sku: string }) => i.sku);
    expect(await skus('q=pulpen')).toEqual(['BRG-001', 'BRG-002']);
    expect(await skus('category=Printer')).toEqual(['BRG-017', 'BRG-018']);
    expect(await skus('low_stock=true&sort=-stock')).toEqual(['BRG-007', 'BRG-002', 'BRG-005', 'BRG-015', 'BRG-009']);
    expect(await skus('status=inactive')).toEqual(['BRG-020']);
    expect(await skus('low_stock=false')).toHaveLength(19);
  });

  it('422 untuk query tidak dikenal', async () => {
    const res = await request(app).get('/api/items?status=semua&sort=harga&low_stock=ya');
    expect(res.status).toBe(422);
    expect(res.body.error.details.map((d: { field: string }) => d.field).sort()).toEqual(['low_stock', 'sort', 'status']);
  });
});

describe('GET /api/items/suggestions dan /:id', () => {
  it('saran kategori dan rak', async () => {
    const res = await request(app).get('/api/items/suggestions');
    expect(res.status).toBe(200);
    expect(res.body.categories).toContain('ATK');
    expect(res.body.rack_locations).toContain('R1-A');
  });

  it('detail barang, 404 untuk id tidak ada atau bukan angka', async () => {
    expect((await request(app).get('/api/items/9')).body).toMatchObject({ sku: 'BRG-009', stock: 0, is_low_stock: true });
    for (const id of ['999', 'abc', '0']) {
      const res = await request(app).get(`/api/items/${id}`);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
  });
});

describe('POST /api/items', () => {
  it('201 + Location; teks di-trim, opsional kosong → null, stok di body diabaikan', async () => {
    const res = await request(app)
      .post('/api/items')
      .send({ sku: ' BRG-100 ', name: ' Spidol ', category: '  ', rack_location: 'R5-A', min_stock: 4, stock: 999, is_low_stock: true });
    expect(res.status).toBe(201);
    expect(res.headers.location).toBe(`/api/items/${res.body.id}`);
    expect(res.body).toMatchObject({
      sku: 'BRG-100',
      name: 'Spidol',
      category: null,
      rack_location: 'R5-A',
      min_stock: 4,
      is_active: true,
      stock: 0,
      is_low_stock: true, // aktif, min 4, stok 0
    });
  });

  it('409 SKU_ALREADY_EXISTS', async () => {
    const res = await request(app).post('/api/items').send({ sku: 'brg-001', name: 'Duplikat' });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: { code: 'SKU_ALREADY_EXISTS', message: 'SKU brg-001 sudah dipakai barang lain.' } });
  });

  it('422 VALIDATION_ERROR per field sesuai batas kontrak', async () => {
    const res = await request(app)
      .post('/api/items')
      .send({ sku: 'x'.repeat(33), name: '   ', category: 'y'.repeat(51), min_stock: '3', is_active: 'ya' });
    expect(res.status).toBe(422);
    const fields = Object.fromEntries(res.body.error.details.map((d: { field: string; message: string }) => [d.field, d.message]));
    expect(fields).toEqual({
      sku: 'SKU maksimal 32 karakter.',
      name: 'Nama barang wajib diisi.',
      category: 'Kategori maksimal 50 karakter.',
      min_stock: 'Stok minimum harus berupa angka.',
      is_active: 'Status aktif harus true atau false.',
    });
  });
});

describe('PATCH /api/items/:id', () => {
  it('mengubah sebagian field, termasuk menonaktifkan (US-03, US-04)', async () => {
    const res = await request(app).patch('/api/items/3').send({ rack_location: 'R3-C', is_active: false });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: 3, sku: 'BRG-003', rack_location: 'R3-C', is_active: false, stock: 40 });
  });

  it('mengosongkan kategori dengan string kosong atau null', async () => {
    expect((await request(app).patch('/api/items/1').send({ category: '' })).body.category).toBeNull();
    expect((await request(app).patch('/api/items/2').send({ category: null })).body.category).toBeNull();
  });

  it('stok tidak bisa diubah lewat PATCH', async () => {
    const res = await request(app).patch('/api/items/1').send({ stock: 999 });
    expect(res.status).toBe(200);
    expect(res.body.stock).toBe(18);
  });

  it('404, 409, dan 422', async () => {
    expect((await request(app).patch('/api/items/999').send({ name: 'X' })).status).toBe(404);
    expect((await request(app).patch('/api/items/2').send({ sku: 'BRG-001' })).status).toBe(409);
    expect((await request(app).patch('/api/items/2').send({ name: '' })).status).toBe(422);
  });
});

describe('DELETE /api/items/:id', () => {
  it('405 METHOD_NOT_ALLOWED; barang tidak terhapus', async () => {
    const res = await request(app).delete('/api/items/1');
    expect(res.status).toBe(405);
    expect(res.body.error.code).toBe('METHOD_NOT_ALLOWED');
    expect((await request(app).get('/api/items/1')).status).toBe(200);
  });
});
