import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { openDatabase, type DB } from './db/index.js';

let db: DB;
beforeEach(() => {
  db = openDatabase(':memory:');
});
afterEach(() => db.close());

describe('app scaffold', () => {
  it('membalas 404 NOT_FOUND dengan format error kontrak untuk endpoint yang belum ada', async () => {
    const res = await request(createApp({ db })).get('/api/tidak-ada');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Endpoint tidak ditemukan.' } });
  });

  it('menolak request tulis tanpa Content-Type JSON (proteksi CSRF)', async () => {
    const res = await request(createApp({ db }))
      .post('/api/items')
      .set('Content-Type', 'text/plain')
      .send('sku=BRG-01');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });

  it('menerima POST tanpa body asalkan Content-Type JSON (mis. logout dari curl)', async () => {
    const res = await request(createApp({ db }))
      .post('/api/auth/logout')
      .set('Content-Type', 'application/json; charset=utf-8')
      .set('Content-Length', '0');
    expect(res.status).toBe(204);
  });

  it('menolak POST tanpa Content-Type sama sekali', async () => {
    const res = await request(createApp({ db })).post('/api/auth/logout');
    expect(res.status).toBe(400);
  });

  it('membalas 400 BAD_REQUEST untuk JSON rusak', async () => {
    const res = await request(createApp({ db }))
      .post('/api/items')
      .set('Content-Type', 'application/json')
      .send('{"sku":');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'BAD_REQUEST', message: 'Format JSON tidak valid.' } });
  });

  it('tidak membocorkan header x-powered-by', async () => {
    const res = await request(createApp({ db })).get('/api/tidak-ada');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
