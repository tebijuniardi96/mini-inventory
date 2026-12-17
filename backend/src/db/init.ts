import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { BACKEND_ROOT } from '../config.js';

/** backend/src/db/init — dibaca dari src juga saat backend dijalankan dari dist/. */
export const INIT_DIR = path.join(BACKEND_ROOT, 'src', 'db', 'init');

export const INIT_FILES = {
  setup: '00-test-db.sql',
  schema: '01-schema.sql',
  seed: '02-seed.sql',
} as const;

export interface InitOptions {
  /** Jalankan 02-seed.sql. Default true. */
  seed?: boolean;
  /** Hapus file database yang sudah ada lalu buat ulang. Default false. */
  force?: boolean;
  /** Folder file SQL. Default INIT_DIR. */
  dir?: string;
}

export class DatabaseExistsError extends Error {
  constructor(readonly file: string) {
    super(`Database sudah ada: ${file}. Pakai --force untuk membuat ulang (SEMUA data lama akan hilang).`);
    this.name = 'DatabaseExistsError';
  }
}

const readSql = (dir: string, file: string) => fs.readFileSync(path.join(dir, file), 'utf8');

/**
 * Membuat database "mini_inventory" dari backend/src/db/init:
 * 00-test-db.sql (pengaturan file) → 01-schema.sql → 02-seed.sql (opsional).
 * Skema dan seed masing-masing dijalankan dalam satu transaksi; jika gagal, tidak ada yang setengah jadi.
 * @returns koneksi terbuka; pemanggil wajib menutupnya.
 */
export function initDatabase(file: string, options: InitOptions = {}): Database.Database {
  const { seed = true, force = false, dir = INIT_DIR } = options;
  const inMemory = file === ':memory:';

  if (!inMemory) {
    if (fs.existsSync(file)) {
      if (!force) throw new DatabaseExistsError(file);
      for (const suffix of ['', '-wal', '-shm']) fs.rmSync(`${file}${suffix}`, { force: true });
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }

  const db = new Database(file);
  try {
    // PRAGMA encoding/journal_mode tidak boleh di dalam transaksi.
    db.exec(readSql(dir, INIT_FILES.setup));
    db.transaction(() => db.exec(readSql(dir, INIT_FILES.schema)))();
    if (seed) db.transaction(() => db.exec(readSql(dir, INIT_FILES.seed)))();
    return db;
  } catch (err) {
    db.close();
    throw err;
  }
}
