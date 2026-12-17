import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase, type DB } from './index.js';
import { migrate } from './migrate.js';

let db: DB;
beforeEach(() => {
  db = openDatabase(':memory:');
});
afterEach(() => db.close());

describe('openDatabase + migrate', () => {
  it('membuat semua tabel, view, dan trigger dari docs/erd.md', () => {
    const names = db
      .prepare(`SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name`)
      .all()
      .map((r) => `${(r as { type: string }).type}:${(r as { name: string }).name}`);
    expect(names).toEqual(
      expect.arrayContaining([
        'table:items',
        'table:stock_transactions',
        'table:users',
        'view:v_item_stock',
        'trigger:trg_trx_no_negative_stock',
        'trigger:trg_trx_no_update',
        'trigger:trg_trx_no_delete',
        'trigger:trg_items_updated_at',
      ]),
    );
  });

  it('mengaktifkan foreign_keys dan mencatat versi skema', () => {
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(db.pragma('user_version', { simple: true })).toBe(1);
  });

  it('idempoten: migrasi ulang tidak menjalankan apa pun', () => {
    expect(migrate(db)).toEqual([]);
  });

  it('trigger menolak stok minus', () => {
    db.prepare(`INSERT INTO users (username, password_hash) VALUES ('admin', 'x')`).run();
    db.prepare(`INSERT INTO items (sku, name) VALUES ('BRG-01', 'Pulpen')`).run();
    expect(() =>
      db
        .prepare(`INSERT INTO stock_transactions (item_id, user_id, type, qty_delta, trx_date) VALUES (1, 1, 'OUT', -1, '2026-12-17')`)
        .run(),
    ).toThrow(/Stok tidak boleh minus/);
  });
});
