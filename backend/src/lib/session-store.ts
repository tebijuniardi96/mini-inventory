import session, { type SessionData } from 'express-session';
import type { DB } from '../db/index.js';

const EIGHT_HOURS = 8 * 60 * 60 * 1000;

export interface SqliteSessionStoreOptions {
  /** Jeda pembersihan sesi kedaluwarsa. Default 15 menit; 0 = tanpa pembersihan otomatis. */
  cleanupIntervalMs?: number;
  /** Jam untuk test. Default Date.now. */
  now?: () => number;
}

type Callback = (err?: unknown) => void;

/**
 * Store `express-session` di tabel `sessions` pada database SQLite aplikasi (docs/erd.md, Lain-lain).
 * Tabel dibuat di sini, bukan lewat migrasi, karena bukan bagian dari model domain.
 */
export class SqliteSessionStore extends session.Store {
  private readonly now: () => number;
  private readonly timer?: NodeJS.Timeout;
  private readonly stmt;

  constructor(db: DB, { cleanupIntervalMs = 15 * 60 * 1000, now = Date.now }: SqliteSessionStoreOptions = {}) {
    super();
    this.now = now;
    db.exec(`CREATE TABLE IF NOT EXISTS sessions (
      sid        TEXT    PRIMARY KEY,
      sess       TEXT    NOT NULL,
      expires_at INTEGER NOT NULL
    ) STRICT`);
    this.stmt = {
      get: db.prepare(`SELECT sess FROM sessions WHERE sid = ? AND expires_at > ?`),
      set: db.prepare(
        `INSERT INTO sessions (sid, sess, expires_at) VALUES (?, ?, ?)
         ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expires_at = excluded.expires_at`,
      ),
      touch: db.prepare(`UPDATE sessions SET expires_at = ? WHERE sid = ?`),
      destroy: db.prepare(`DELETE FROM sessions WHERE sid = ?`),
      clearExpired: db.prepare(`DELETE FROM sessions WHERE expires_at <= ?`),
    };
    if (cleanupIntervalMs > 0) {
      this.timer = setInterval(() => this.clearExpired(), cleanupIntervalMs);
      this.timer.unref(); // jangan menahan proses tetap hidup
    }
  }

  private expiresAt(sess: SessionData): number {
    const expires = sess.cookie?.expires;
    return expires ? new Date(expires).getTime() : this.now() + EIGHT_HOURS;
  }

  override get(sid: string, cb: (err: unknown, session?: SessionData | null) => void): void {
    try {
      const row = this.stmt.get.get(sid, this.now()) as { sess: string } | undefined;
      cb(null, row ? (JSON.parse(row.sess) as SessionData) : null);
    } catch (err) {
      cb(err);
    }
  }

  override set(sid: string, sess: SessionData, cb?: Callback): void {
    try {
      this.stmt.set.run(sid, JSON.stringify(sess), this.expiresAt(sess));
      cb?.();
    } catch (err) {
      cb?.(err);
    }
  }

  override touch(sid: string, sess: SessionData, cb?: Callback): void {
    try {
      this.stmt.touch.run(this.expiresAt(sess), sid);
      cb?.();
    } catch (err) {
      cb?.(err);
    }
  }

  override destroy(sid: string, cb?: Callback): void {
    try {
      this.stmt.destroy.run(sid);
      cb?.();
    } catch (err) {
      cb?.(err);
    }
  }

  /** Hapus sesi kedaluwarsa; mengembalikan jumlah yang dihapus. */
  clearExpired(): number {
    return this.stmt.clearExpired.run(this.now()).changes;
  }

  close(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
