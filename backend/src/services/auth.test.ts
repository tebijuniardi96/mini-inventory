import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DB } from '../db/index.js';
import { initDatabase } from '../db/init.js';
import { AppError } from '../lib/errors.js';
import { LoginRateLimiter, setPassword, verifyLogin } from './auth.js';

// Cost 4 agar test cepat; cost sungguhan (12) dipakai default.
const COST = 4;
const PASSWORD = 'password-test-123';

let db: DB;
beforeEach(() => {
  db = initDatabase(':memory:'); // seed: user admin dengan password_hash yang sengaja tidak valid
});
afterEach(() => db.close());

describe('verifyLogin', () => {
  it('user seed belum bisa login sebelum password diset', async () => {
    expect(await verifyLogin(db, 'admin', '!belum-diset')).toBeNull();
  });

  it('berhasil dengan password yang benar (username di-trim)', async () => {
    await setPassword(db, 'admin', PASSWORD, COST);
    expect(await verifyLogin(db, ' admin ', PASSWORD)).toEqual({ id: 1, username: 'admin' });
  });

  it('gagal tanpa membedakan password salah atau user tidak ada', async () => {
    await setPassword(db, 'admin', PASSWORD, COST);
    expect(await verifyLogin(db, 'admin', 'salah-sekali')).toBeNull();
    expect(await verifyLogin(db, 'tidak-ada', PASSWORD)).toBeNull();
  });
});

describe('setPassword', () => {
  it('memperbarui user yang ada dan menyimpan hash bcrypt, bukan password asli', async () => {
    expect(await setPassword(db, 'admin', PASSWORD, COST)).toBe('updated');
    const { password_hash } = db.prepare(`SELECT password_hash FROM users WHERE username = 'admin'`).get() as {
      password_hash: string;
    };
    expect(password_hash).toMatch(/^\$2[aby]\$04\$/);
    expect(password_hash).not.toContain(PASSWORD);
  });

  it('membuat user baru jika belum ada', async () => {
    expect(await setPassword(db, 'kasir', PASSWORD, COST)).toBe('created');
    expect(await verifyLogin(db, 'kasir', PASSWORD)).toMatchObject({ username: 'kasir' });
  });

  it.each([
    ['terlalu pendek', 'admin', '1234567', /minimal 8/],
    ['lebih dari 72 byte', 'admin', 'x'.repeat(73), /maksimal 72/],
    ['username kosong', '  ', PASSWORD, /Username wajib/],
  ])('menolak %s', async (_label, username, password, message) => {
    await expect(setPassword(db, username, password, COST)).rejects.toThrow(message);
    await expect(setPassword(db, username, password, COST)).rejects.toBeInstanceOf(AppError);
  });
});

describe('LoginRateLimiter', () => {
  it('memblokir setelah 5 kali gagal dalam 1 menit, lalu terbuka lagi', () => {
    let now = 0;
    const limiter = new LoginRateLimiter({ now: () => now });
    for (let i = 0; i < 5; i++) {
      expect(limiter.isBlocked('ip')).toBe(false);
      limiter.recordFailure('ip');
      now += 1_000;
    }
    expect(limiter.isBlocked('ip')).toBe(true);
    expect(limiter.isBlocked('ip-lain')).toBe(false);
    now += 60_000;
    expect(limiter.isBlocked('ip')).toBe(false);
  });

  it('reset menghapus hitungan gagal', () => {
    const limiter = new LoginRateLimiter({ max: 2 });
    limiter.recordFailure('ip');
    limiter.recordFailure('ip');
    expect(limiter.isBlocked('ip')).toBe(true);
    limiter.reset('ip');
    expect(limiter.isBlocked('ip')).toBe(false);
  });
});
