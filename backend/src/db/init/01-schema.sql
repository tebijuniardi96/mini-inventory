-- 01-schema.sql — skema lengkap database "mini_inventory" (SQLite).
-- Terjemahan langsung dari docs/erd.md (bagian DDL), lengkap dengan CHECK, FK, index, trigger, dan view.
-- Pernyataan di bawah HARUS identik dengan backend/migrations/001_init.sql; test init.test.ts memeriksanya.
-- Ubah docs/erd.md dulu, lalu migrasi baru, lalu file ini.

CREATE TABLE users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT    NOT NULL UNIQUE
                CHECK (username = trim(username) AND username <> ''),
  password_hash TEXT    NOT NULL,
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE TABLE items (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  sku           TEXT    NOT NULL UNIQUE COLLATE NOCASE
                CHECK (sku = trim(sku) AND sku <> ''),
  name          TEXT    NOT NULL
                CHECK (name = trim(name) AND name <> ''),
  category      TEXT
                CHECK (category IS NULL OR (category = trim(category) AND category <> '')),
  rack_location TEXT
                CHECK (rack_location IS NULL OR (rack_location = trim(rack_location) AND rack_location <> '')),
  min_stock     INTEGER NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE TABLE stock_transactions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id     INTEGER NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  type        TEXT    NOT NULL CHECK (type IN ('IN', 'OUT', 'ADJUST')),
  qty_delta   INTEGER NOT NULL,
  trx_date    TEXT    NOT NULL CHECK (trx_date IS date(trx_date)),
  note        TEXT,
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (
    (type = 'IN'     AND qty_delta > 0) OR
    (type = 'OUT'    AND qty_delta < 0) OR
    (type = 'ADJUST' AND qty_delta <> 0)
  ),
  CHECK (type <> 'ADJUST' OR (note IS NOT NULL AND trim(note) <> ''))
) STRICT;

CREATE INDEX idx_trx_item_date  ON stock_transactions (item_id, trx_date);
CREATE INDEX idx_trx_date       ON stock_transactions (trx_date, id);
CREATE INDEX idx_trx_created_at ON stock_transactions (created_at, id);

-- Stok tidak boleh minus pada tanggal transaksi maupun tanggal sesudahnya.
CREATE TRIGGER trg_trx_no_negative_stock
BEFORE INSERT ON stock_transactions
WHEN NEW.qty_delta < 0
BEGIN
  SELECT RAISE(ABORT, 'Stok tidak boleh minus')
  WHERE EXISTS (
    SELECT 1
    FROM (
      SELECT NEW.trx_date AS d
      UNION
      SELECT trx_date FROM stock_transactions
      WHERE item_id = NEW.item_id AND trx_date > NEW.trx_date
    ) AS dates
    WHERE (SELECT COALESCE(SUM(qty_delta), 0) FROM stock_transactions
           WHERE item_id = NEW.item_id AND trx_date <= dates.d)
          + NEW.qty_delta < 0
  );
END;

-- Append-only.
CREATE TRIGGER trg_trx_no_update
BEFORE UPDATE ON stock_transactions
BEGIN
  SELECT RAISE(ABORT, 'Transaksi tidak boleh diubah; gunakan ADJUST');
END;

CREATE TRIGGER trg_trx_no_delete
BEFORE DELETE ON stock_transactions
BEGIN
  SELECT RAISE(ABORT, 'Transaksi tidak boleh dihapus; gunakan ADJUST');
END;

-- updated_at otomatis (recursive_triggers default OFF, jadi tidak berulang).
CREATE TRIGGER trg_items_updated_at
AFTER UPDATE ON items
WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE items SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  WHERE id = NEW.id;
END;

-- Daftar stok, penanda menipis (US-08, US-09), dashboard, ekspor CSV.
CREATE VIEW v_item_stock AS
SELECT i.id, i.sku, i.name, i.category, i.rack_location,
       i.min_stock, i.is_active,
       COALESCE(SUM(t.qty_delta), 0) AS stock,
       (i.is_active = 1
        AND i.min_stock > 0
        AND COALESCE(SUM(t.qty_delta), 0) <= i.min_stock) AS is_low_stock
FROM items i
LEFT JOIN stock_transactions t ON t.item_id = i.id
GROUP BY i.id;

-- Tandai versi skema = migrasi terakhir yang sudah tercakup (001), supaya backend
-- tidak menjalankan ulang migrasi pada database yang dibuat dari file ini.
PRAGMA user_version = 1;
