import type { Express } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import type { DB } from '../db/index.js';
import { initDatabase } from '../db/init.js';
import { SqliteSessionStore } from '../lib/session-store.js';
import { setPassword } from '../services/auth.js';

const PASSWORD = 'password-test-123';

let db: DB;
let store: SqliteSessionStore;
let app: Express;

beforeEach(async () => {
  db = initDatabase(':memory:');
  await setPassword(db, 'admin', PASSWORD, 4);
  store = new SqliteSessionStore(db, { cleanupIntervalMs: 0 });
  app = createApp({ db, sessionSecret: 'secret-test-minimal-32-karakter-xx', sessionStore: store });
});
afterEach(() => {
  store.close();
  db.close();
});

const login = (agent: ReturnType<typeof request.agent>, password = PASSWORD) =>
  agent.post('/api/auth/login').send({ username: 'admin', password });

describe('POST /api/auth/login', () => {
  it('200 dengan user, dan cookie sid HttpOnly, SameSite=Lax, 8 jam', async () => {
    const res = await login(request.agent(app));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ user: { id: 1, username: 'admin' } });
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/^sid=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Path=\//);
    // express-session menulis Expires (bukan Max-Age): harus ±8 jam dari sekarang.
    const expires = Date.parse(/Expires=([^;]+)/i.exec(cookie)![1]!);
    expect(Math.abs(expires - Date.now() - 8 * 60 * 60 * 1000)).toBeLessThan(60_000);
  });

  it('401 INVALID_CREDENTIALS dengan pesan yang sama untuk password salah maupun user tidak ada', async () => {
    const wrongPassword = await login(request.agent(app), 'salah-sekali');
    const unknownUser = await request(app).post('/api/auth/login').send({ username: 'tidak-ada', password: PASSWORD });
    for (const res of [wrongPassword, unknownUser]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: { code: 'INVALID_CREDENTIALS', message: 'Username atau password salah.' } });
      expect(res.headers['set-cookie']).toBeUndefined();
    }
  });

  it('422 VALIDATION_ERROR jika username atau password kosong', async () => {
    const res = await request(app).post('/api/auth/login').send({ username: ' ' });
    expect(res.status).toBe(422);
    expect(res.body.error.details.map((d: { field: string }) => d.field).sort()).toEqual(['password', 'username']);
  });

  it('429 RATE_LIMITED setelah 5 kali gagal dalam 1 menit, bahkan dengan password benar', async () => {
    for (let i = 0; i < 5; i++) expect((await login(request.agent(app), 'salah')).status).toBe(401);
    const blocked = await login(request.agent(app));
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });

  it('memberi ID sesi baru setiap login (mencegah session fixation)', async () => {
    const agent = request.agent(app);
    const first = String((await login(agent)).headers['set-cookie']).split(';')[0];
    const second = String((await login(agent)).headers['set-cookie']).split(';')[0];
    expect(first).not.toBe(second);
  });
});

describe('GET /api/auth/me dan POST /api/auth/logout', () => {
  it('me 401 tanpa login, 200 setelah login', async () => {
    const agent = request.agent(app);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
    await login(agent);
    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body).toEqual({ user: { id: 1, username: 'admin' } });
  });

  it('logout 204, menghapus sesi di database, dan me kembali 401', async () => {
    const agent = request.agent(app);
    await login(agent);
    expect((db.prepare(`SELECT COUNT(*) AS n FROM sessions`).get() as { n: number }).n).toBe(1);

    const res = await agent.post('/api/auth/logout').set('Content-Type', 'application/json');
    expect(res.status).toBe(204);
    expect(String(res.headers['set-cookie'])).toMatch(/^sid=;/);
    expect((db.prepare(`SELECT COUNT(*) AS n FROM sessions`).get() as { n: number }).n).toBe(0);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('logout tetap 204 walaupun belum login', async () => {
    const res = await request(app).post('/api/auth/logout').set('Content-Type', 'application/json');
    expect(res.status).toBe(204);
  });

  it('cookie yang dipalsukan tidak dianggap login', async () => {
    const res = await request(app).get('/api/auth/me').set('Cookie', 'sid=s%3Apalsu.tandatangan-salah');
    expect(res.status).toBe(401);
  });
});

describe('sesi dipakai endpoint lain', () => {
  it('POST /api/transactions memakai user dari sesi login', async () => {
    const agent = request.agent(app);
    expect((await agent.post('/api/transactions').send({ item_id: 1, type: 'IN', quantity: 1 })).status).toBe(401);

    await login(agent);
    const res = await agent.post('/api/transactions').send({ item_id: 1, type: 'IN', quantity: 2, trx_date: '2026-12-16' });
    expect(res.status).toBe(201);
    expect(db.prepare(`SELECT user_id FROM stock_transactions WHERE id = ?`).get(res.body.transaction.id)).toEqual({ user_id: 1 });
  });

  it('user yang dihapus langsung kehilangan akses walau sesinya masih ada', async () => {
    const agent = request.agent(app);
    await setPassword(db, 'sementara', PASSWORD, 4);
    await agent.post('/api/auth/login').send({ username: 'sementara', password: PASSWORD });
    expect((await agent.get('/api/auth/me')).status).toBe(200);
    db.prepare(`DELETE FROM users WHERE username = 'sementara'`).run();
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });
});
