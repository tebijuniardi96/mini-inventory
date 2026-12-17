import type { SessionData } from 'express-session';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase, type DB } from '../db/index.js';
import { SqliteSessionStore } from './session-store.js';

let db: DB;
let now: number;
let store: SqliteSessionStore;

beforeEach(() => {
  db = openDatabase(':memory:');
  now = Date.parse('2026-12-17T03:00:00Z');
  store = new SqliteSessionStore(db, { cleanupIntervalMs: 0, now: () => now });
});
afterEach(() => {
  store.close();
  db.close();
});

const sess = (userId: number, expiresInMs: number) =>
  ({ cookie: { originalMaxAge: expiresInMs, expires: new Date(now + expiresInMs) }, userId }) as unknown as SessionData;

// Bungkus callback menjadi Promise.
const get = (sid: string) => new Promise<SessionData | null | undefined>((ok, fail) => store.get(sid, (e, s) => (e ? fail(e) : ok(s))));
const set = (sid: string, s: SessionData) => new Promise<void>((ok, fail) => store.set(sid, s, (e) => (e ? fail(e) : ok())));
const destroy = (sid: string) => new Promise<void>((ok, fail) => store.destroy(sid, (e) => (e ? fail(e) : ok())));

describe('SqliteSessionStore', () => {
  it('membuat tabel sessions di database aplikasi', () => {
    expect(db.prepare(`SELECT name FROM sqlite_master WHERE name = 'sessions'`).get()).toEqual({ name: 'sessions' });
  });

  it('menyimpan, membaca, dan menimpa sesi', async () => {
    await set('a', sess(1, 60_000));
    expect(await get('a')).toMatchObject({ userId: 1 });
    await set('a', sess(2, 60_000));
    expect(await get('a')).toMatchObject({ userId: 2 });
    expect(await get('tidak-ada')).toBeNull();
  });

  it('tidak mengembalikan sesi yang sudah kedaluwarsa, dan clearExpired menghapusnya', async () => {
    await set('lama', sess(1, 1_000));
    await set('baru', sess(1, 60_000));
    now += 2_000;
    expect(await get('lama')).toBeNull();
    expect(await get('baru')).not.toBeNull();
    expect(store.clearExpired()).toBe(1);
  });

  it('touch memperbarui waktu kedaluwarsa', async () => {
    await set('a', sess(1, 1_000));
    await new Promise<void>((ok) => store.touch('a', sess(1, 60_000), () => ok()));
    now += 2_000;
    expect(await get('a')).not.toBeNull();
  });

  it('destroy menghapus sesi', async () => {
    await set('a', sess(1, 60_000));
    await destroy('a');
    expect(await get('a')).toBeNull();
  });
});
