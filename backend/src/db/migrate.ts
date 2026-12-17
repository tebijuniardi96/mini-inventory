import fs from 'node:fs';
import path from 'node:path';
import type { Database } from 'better-sqlite3';

/** backend/migrations — sama untuk src/db (dev) dan dist/db (build). */
export const MIGRATIONS_DIR = path.resolve(import.meta.dirname, '..', '..', 'migrations');

const FILE_PATTERN = /^(\d{3})_[\w-]+\.sql$/;

/**
 * Menjalankan file migrasi yang belum diterapkan, berurutan.
 * Versi skema disimpan di PRAGMA user_version; tiap file dijalankan dalam satu transaksi.
 * @returns nama file yang baru diterapkan
 */
export function migrate(db: Database, dir = MIGRATIONS_DIR): string[] {
  const current = db.pragma('user_version', { simple: true }) as number;
  const pending = fs
    .readdirSync(dir)
    .map((file) => ({ file, match: FILE_PATTERN.exec(file) }))
    .filter((m): m is { file: string; match: RegExpExecArray } => m.match !== null)
    .map(({ file, match }) => ({ file, version: Number(match[1]) }))
    .sort((a, b) => a.version - b.version)
    .filter((m) => m.version > current);

  for (const { file, version } of pending) {
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    db.transaction(() => {
      db.exec(sql);
      db.pragma(`user_version = ${version}`);
    })();
  }
  return pending.map((m) => m.file);
}
