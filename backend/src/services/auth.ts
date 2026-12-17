import bcrypt from 'bcryptjs';
import type { DB } from '../db/index.js';
import type { SessionUser } from '../lib/auth.js';
import { AppError } from '../lib/errors.js';

/** Cost bcrypt untuk password sungguhan (docs/erd.md). */
export const BCRYPT_COST = 12;

/** bcrypt hanya memakai 72 byte pertama; password lebih panjang ditolak agar tidak menyesatkan. */
const MAX_PASSWORD_BYTES = 72;
const MIN_PASSWORD_LENGTH = 8;

export function hashPassword(password: string, cost = BCRYPT_COST): Promise<string> {
  return bcrypt.hash(password, cost);
}

let dummyHash: Promise<string> | undefined;
/** Hash pengganti saat user tidak ada, agar waktu respons tidak membocorkan username yang valid. */
const getDummyHash = () => (dummyHash ??= hashPassword('dummy-password-untuk-menyamakan-waktu'));

const isBcryptHash = (hash: string) => /^\$2[aby]\$\d{2}\$/.test(hash);

/**
 * Memeriksa username + password. Selalu menjalankan satu perbandingan bcrypt,
 * termasuk saat user tidak ada atau password-nya belum diset.
 * @returns user jika cocok, null jika tidak (tanpa membedakan penyebabnya).
 */
export async function verifyLogin(db: DB, username: string, password: string): Promise<SessionUser | null> {
  const row = db.prepare(`SELECT id, username, password_hash FROM users WHERE username = ?`).get(username.trim()) as
    | { id: number; username: string; password_hash: string }
    | undefined;

  const usable = row !== undefined && isBcryptHash(row.password_hash);
  const ok = await bcrypt.compare(password, usable ? row.password_hash : await getDummyHash());
  return ok && usable ? { id: row.id, username: row.username } : null;
}

export function findUser(db: DB, id: number): SessionUser | null {
  return (db.prepare(`SELECT id, username FROM users WHERE id = ?`).get(id) as SessionUser | undefined) ?? null;
}

/**
 * Menyetel password user; membuat user jika belum ada (mis. database tanpa seed).
 * @returns 'created' atau 'updated'
 */
export async function setPassword(
  db: DB,
  username: string,
  password: string,
  cost = BCRYPT_COST,
): Promise<'created' | 'updated'> {
  const name = username.trim();
  if (!name) throw new AppError(422, 'VALIDATION_ERROR', 'Username wajib diisi.');
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new AppError(422, 'VALIDATION_ERROR', `Password minimal ${MIN_PASSWORD_LENGTH} karakter.`);
  }
  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    throw new AppError(422, 'VALIDATION_ERROR', `Password maksimal ${MAX_PASSWORD_BYTES} byte.`);
  }

  const hash = await hashPassword(password, cost);
  const exists = db.prepare(`SELECT 1 FROM users WHERE username = ?`).get(name) !== undefined;
  db.prepare(
    `INSERT INTO users (username, password_hash) VALUES (?, ?)
     ON CONFLICT(username) DO UPDATE SET password_hash = excluded.password_hash`,
  ).run(name, hash);
  return exists ? 'updated' : 'created';
}

export interface LoginRateLimiterOptions {
  /** Jumlah gagal yang diizinkan dalam satu jendela. Default 5 (kontrak §1.1). */
  max?: number;
  /** Panjang jendela. Default 60 detik. */
  windowMs?: number;
  now?: () => number;
}

/**
 * Membatasi percobaan login yang gagal per kunci (alamat IP), di memori.
 * Setelah `max` kali gagal dalam `windowMs`, percobaan berikutnya ditolak sampai jendela lewat.
 */
export class LoginRateLimiter {
  private readonly failures = new Map<string, number[]>();
  private readonly max: number;
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor({ max = 5, windowMs = 60_000, now = Date.now }: LoginRateLimiterOptions = {}) {
    this.max = max;
    this.windowMs = windowMs;
    this.now = now;
  }

  private recent(key: string): number[] {
    const cutoff = this.now() - this.windowMs;
    const list = (this.failures.get(key) ?? []).filter((t) => t > cutoff);
    if (list.length) this.failures.set(key, list);
    else this.failures.delete(key);
    return list;
  }

  isBlocked(key: string): boolean {
    return this.recent(key).length >= this.max;
  }

  recordFailure(key: string): void {
    this.failures.set(key, [...this.recent(key), this.now()]);
  }

  reset(key: string): void {
    this.failures.delete(key);
  }
}
