import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Database } from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from './index.js';
import { DatabaseExistsError, initDatabase } from './init.js';
import { migrate } from './migrate.js';

const open: Database[] = [];
const track = (db: Database) => (open.push(db), db);
afterEach(() => {
  while (open.length) open.pop()!.close();
});

/** Semua objek skema (tabel, index, trigger, view) dengan SQL yang dinormalisasi spasinya. */
function schemaOf(db: Database) {
  return db
    .prepare(`SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name`)
    .all()
    .map((r) => {
      const row = r as { type: string; name: string; sql: string | null };
      return { ...row, sql: row.sql?.replace(/\s+/g, ' ').trim() ?? null };
    });
}

type StockRow = { sku: string; stock: number; is_low_stock: number; is_active: number; min_stock: number };

describe('01-schema.sql', () => {
  it('identik dengan hasil migrasi backend (docs/erd.md tidak boleh punya dua versi)', () => {
    const fromInit = track(initDatabase(':memory:', { seed: false }));
    const fromMigrations = track(openDatabase(':memory:'));
    expect(schemaOf(fromInit)).toEqual(schemaOf(fromMigrations));
    expect(fromInit.pragma('user_version', { simple: true })).toBe(fromMigrations.pragma('user_version', { simple: true }));
  });

  it('membuat 3 tabel STRICT, 3 index, 4 trigger, dan view v_item_stock', () => {
    const db = track(initDatabase(':memory:', { seed: false }));
    const count = (type: string) =>
      (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = ? AND name NOT LIKE 'sqlite_%'`).get(type) as { n: number }).n;
    expect([count('table'), count('index'), count('trigger'), count('view')]).toEqual([3, 3, 4, 1]);
    const strict = db.prepare(`SELECT name FROM pragma_table_list WHERE strict = 1 AND schema = 'main' ORDER BY name`).all();
    expect(strict).toEqual([{ name: 'items' }, { name: 'stock_transactions' }, { name: 'users' }]);
  });

  it('menegakkan constraint utama ERD', () => {
    const db = track(initDatabase(':memory:', { seed: false }));
    db.exec(`INSERT INTO users (username, password_hash) VALUES ('admin', 'x'); INSERT INTO items (sku, name) VALUES ('A-1', 'Barang')`);
    const trx = db.prepare(`INSERT INTO stock_transactions (item_id, user_id, type, qty_delta, trx_date, note) VALUES (?, 1, ?, ?, ?, ?)`);
    expect(() => db.prepare(`INSERT INTO items (sku, name) VALUES ('a-1', 'Duplikat')`).run()).toThrow(/UNIQUE/);
    expect(() => db.prepare(`INSERT INTO items (sku, name) VALUES (' B ', 'Spasi')`).run()).toThrow(/CHECK/);
    expect(() => trx.run(1, 'OUT', -1, '2026-12-17', null)).toThrow(/Stok tidak boleh minus/);
    expect(() => trx.run(1, 'ADJUST', 5, '2026-12-17', '  ')).toThrow(/CHECK/);
    expect(() => trx.run(1, 'IN', 1, '17/12/2026', null)).toThrow(/CHECK/);
    expect(() => trx.run(1, 'IN', 1.5, '2026-12-17', null)).toThrow(/cannot store REAL/);
    expect(() => trx.run(99, 'IN', 1, '2026-12-17', null)).toThrow(/FOREIGN KEY/);
    trx.run(1, 'IN', 2, '2026-12-17', null);
    expect(() => db.exec(`DELETE FROM stock_transactions`)).toThrow(/tidak boleh dihapus/);
  });
});

describe('02-seed.sql', () => {
  const seeded = () => track(initDatabase(':memory:'));
  const stock = (db: Database) =>
    Object.fromEntries(
      (db.prepare(`SELECT sku, stock, is_low_stock, is_active, min_stock FROM v_item_stock`).all() as StockRow[]).map((r) => [r.sku, r]),
    );

  it('berisi 1 user dan 20 barang dengan SKU unik, 1 di antaranya nonaktif', () => {
    const db = seeded();
    const n = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
    expect(n(`SELECT COUNT(*) AS n FROM users`)).toBe(1);
    expect(n(`SELECT COUNT(*) AS n FROM items`)).toBe(20);
    expect(n(`SELECT COUNT(DISTINCT sku) AS n FROM items`)).toBe(20);
    expect(n(`SELECT COUNT(*) AS n FROM items WHERE is_active = 0`)).toBe(1);
  });

  it('menghasilkan stok sesuai rencana di komentar seed', () => {
    const s = stock(seeded());
    const low = Object.values(s).filter((r) => r.is_low_stock).map((r) => r.sku).sort();
    expect(low).toEqual(['BRG-002', 'BRG-005', 'BRG-007', 'BRG-009', 'BRG-015']);
    expect(s['BRG-009']!.stock).toBe(0);
    expect(s['BRG-010']).toMatchObject({ min_stock: 0, is_low_stock: 0 });
    expect(s['BRG-020']).toMatchObject({ is_active: 0, is_low_stock: 0 });
    expect(s['BRG-006']!.stock).toBe(105);
    expect(s['BRG-019']!.stock).toBe(14);
    expect(Object.values(s).every((r) => r.stock >= 0)).toBe(true);
  });

  it('user seed tidak bisa login (password_hash bukan hash bcrypt)', () => {
    const { password_hash } = seeded().prepare(`SELECT password_hash FROM users`).get() as { password_hash: string };
    expect(password_hash.startsWith('$2')).toBe(false);
  });

  it('database hasil init tidak memicu migrasi ulang saat backend membukanya', () => {
    expect(migrate(seeded())).toEqual([]);
  });
});

describe('initDatabase ke file', () => {
  const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mini-inventory-'));

  it('membuat file mini_inventory.db dengan WAL dan foreign_keys aktif', () => {
    const file = path.join(tmp(), 'data', 'mini_inventory.db');
    const db = track(initDatabase(file));
    expect(fs.existsSync(file)).toBe(true);
    expect(db.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
  });

  it('menolak menimpa database yang sudah ada, kecuali dengan force', () => {
    const file = path.join(tmp(), 'mini_inventory.db');
    initDatabase(file, { seed: false }).close();
    expect(() => initDatabase(file)).toThrow(DatabaseExistsError);
    const db = track(initDatabase(file, { force: true }));
    expect((db.prepare(`SELECT COUNT(*) AS n FROM items`).get() as { n: number }).n).toBe(20);
  });
});
