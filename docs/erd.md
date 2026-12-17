# ERD — Mini Inventory (SQLite)

Turunan dari [prd.md](prd.md). Desain ini sengaja dibuat minimal: tiga tabel dan satu view. Semua tabel memakai mode `STRICT` (SQLite ≥ 3.37), sehingga tipe kolom benar-benar ditegakkan.

## Diagram

```mermaid
erDiagram
    users ||--o{ stock_transactions : "mencatat"
    items ||--o{ stock_transactions : "memiliki"

    users {
        INTEGER id PK "autoincrement"
        TEXT username UK "not null, trim"
        TEXT password_hash "not null, bcrypt"
        TEXT created_at "not null, ISO-8601 UTC"
    }

    items {
        INTEGER id PK "autoincrement"
        TEXT sku UK "not null, trim, nocase"
        TEXT name "not null, trim"
        TEXT category "nullable, trim"
        TEXT rack_location "nullable, trim"
        INTEGER min_stock "not null, default 0, min 0"
        INTEGER is_active "not null, default 1, nilai 0 atau 1"
        TEXT created_at "not null, ISO-8601 UTC"
        TEXT updated_at "not null, ISO-8601 UTC, otomatis"
    }

    stock_transactions {
        INTEGER id PK "autoincrement"
        INTEGER item_id FK "not null, ref items.id"
        INTEGER user_id FK "not null, ref users.id"
        TEXT type "not null, IN atau OUT atau ADJUST"
        INTEGER qty_delta "not null, bertanda, bukan 0"
        TEXT trx_date "not null, YYYY-MM-DD tanggal lokal"
        TEXT note "nullable, wajib untuk ADJUST"
        TEXT created_at "not null, ISO-8601 UTC"
    }
```

## Kardinalitas

| Relasi | Kardinalitas | Arti |
|--------|--------------|------|
| `items` → `stock_transactions` | 1 : 0..N | Satu barang memiliki nol atau banyak transaksi. Setiap transaksi wajib menunjuk tepat satu barang (sesuai PRD: satu barang per transaksi). |
| `users` → `stock_transactions` | 1 : 0..N | Satu user mencatat nol atau banyak transaksi. Setiap transaksi wajib punya pencatat. |

Kedua FK memakai `ON DELETE RESTRICT`. Barang dan user yang sudah punya transaksi tidak bisa dihapus. Barang dinonaktifkan lewat `is_active = 0` (US-04), sehingga riwayatnya tetap utuh.

**Tentang `user_id`.** MVP hanya punya satu akun, dan PRD §6 mengeluarkan "jejak audit per pengguna" dari cakupan. Kolom ini **bukan** fitur audit dan tidak ditampilkan di MVP. Kolom ini disimpan sebagai persiapan murah untuk multi-user, supaya nanti tidak perlu migrasi data transaksi lama.

## Aturan dan constraint

### Stok
- **Stok tidak disimpan sebagai kolom.** Stok dihitung dengan `SUM(qty_delta)`. Dengan begitu stok selalu sama dengan riwayat transaksi (PRD §5.4).
- **`qty_delta` bertanda**, dikunci oleh `CHECK` sesuai `type`:
  - `IN` → `qty_delta > 0`
  - `OUT` → `qty_delta < 0`
  - `ADJUST` → `qty_delta != 0`, dan `note` wajib diisi (tidak boleh kosong atau spasi saja)
- **Stok tidak boleh minus di tanggal mana pun, bukan hanya di total akhir.** Karena tanggal transaksi boleh diisi mundur (PRD §7), transaksi yang mengurangi stok dengan tanggal D dicek terhadap **saldo berjalan di setiap tanggal ≥ D**. Contoh yang ditolak: tanggal 10 masuk 5, lalu dicatat keluar 3 bertanggal 5. Total akhirnya memang 2, tetapi saldo pada tanggal 5 menjadi −3.
  - Saldo dihitung per akhir hari. Transaksi pada tanggal yang sama dianggap terjadi bersamaan.
  - Aturan ini **ditegakkan oleh database** lewat trigger `trg_trx_no_negative_stock` (wajib, lihat DDL). Insert dari skrip atau seed juga ikut dicek. Aplikasi tetap melakukan pengecekan yang sama lebih dulu agar bisa menampilkan pesan yang ramah.
- **Append-only.** `UPDATE` dan `DELETE` pada `stock_transactions` ditolak oleh trigger. Koreksi dilakukan dengan transaksi `ADJUST`.
- **Stok awal** (pertanyaan terbuka PRD §7) dicatat sebagai `ADJUST` dengan catatan "Stok awal". Tidak perlu tabel atau kolom khusus.

### Tanggal dan waktu
- Semua tanggal disimpan sebagai `TEXT` karena SQLite tidak punya tipe tanggal. Format ISO-8601 tetap bisa diurutkan dan difilter rentang dengan perbandingan string.
- **`trx_date`** adalah **tanggal lokal toko** (`YYYY-MM-DD`). Formatnya dikunci dengan `CHECK (trx_date IS date(trx_date))`, yang juga menolak tanggal tidak valid seperti `2026-02-30`. Operatornya harus `IS`, bukan `=`: untuk teks yang bukan tanggal (misalnya `17/12/2026`), `date()` menghasilkan `NULL`, dan `= NULL` membuat `CHECK` lolos.
- **`created_at` / `updated_at`** adalah waktu UTC (`YYYY-MM-DDTHH:MM:SS.sssZ`) dan diisi otomatis oleh database.
- **Aturan "`trx_date` ≤ hari ini" ditegakkan di aplikasi, bukan di database.** SQLite menolak `date('now')` di dalam `CHECK` karena nilainya berubah-ubah. Selain itu `date('now')` memakai UTC, sehingga transaksi yang dicatat antara pukul 00.00–07.00 WIB akan salah ditolak. Aplikasi membandingkan `trx_date` dengan tanggal hari ini menurut zona waktu lokal.

### Normalisasi teks
- `sku`, `name`, `username`, `category`, dan `rack_location` wajib sudah di-trim. `CHECK (kolom = trim(kolom))` menolak spasi di awal atau akhir, dan string kosong juga ditolak. Aplikasi melakukan trim sebelum menyimpan, jadi `"ATK "` dan `"ATK"` tidak menjadi dua kategori berbeda di saran isian (PRD §5.2).
- `sku` memakai `COLLATE NOCASE`, jadi `brg-01` dan `BRG-01` dianggap SKU yang sama.
- `updated_at` diperbarui otomatis oleh trigger `trg_items_updated_at` setiap kali baris `items` diubah.

### Stok menipis
- Barang dianggap **menipis** jika memenuhi ketiga syarat ini: **aktif**, **`min_stock > 0`**, dan **stok ≤ `min_stock`**.
- `min_stock = 0` berarti barang **tidak dipantau**. Dengan aturan ini, barang baru (stok 0, min 0) tidak langsung ditandai menipis.
- Barang nonaktif tidak dihitung, sehingga angka di dashboard (PRD §5.5) hanya mencakup barang aktif.

### Lain-lain
- Sesi login disimpan oleh `SqliteSessionStore` (`backend/src/lib/session-store.ts`, store untuk `express-session`) di tabel `sessions (sid TEXT PK, sess TEXT, expires_at INTEGER)` pada file database yang sama. Tabel ini dibuat oleh store saat backend start (`CREATE TABLE IF NOT EXISTS`), bukan oleh migrasi, dan tidak dimodelkan di ERD domain ini. Sesi kedaluwarsa dibersihkan berkala.
- Password user disimpan sebagai hash bcrypt (`bcryptjs`, cost 12). Password diset lewat `npm run user:password -- <username>`; `02-seed.sql` sengaja tidak menyertakan hash yang valid.
- Wajib menjalankan `PRAGMA foreign_keys = ON;` di setiap koneksi.

## Urutan tampilan

| Tampilan | Urutan | Alasan |
|----------|--------|--------|
| Dashboard: 10 transaksi terakhir | `created_at DESC, id DESC` | Yang dimaksud "terakhir" adalah yang terakhir **dicatat**, termasuk transaksi bertanggal mundur. |
| Riwayat transaksi dan ekspor CSV | `trx_date, id` (atau `DESC`) | Kronologis menurut tanggal transaksi. `id` memastikan urutan tetap stabil jika tanggalnya sama. |

## Index

| Tabel | Index | Untuk |
|-------|-------|-------|
| `items` | `UNIQUE (sku)` (otomatis dari constraint kolom) | SKU unik dan pencarian |
| `stock_transactions` | `(item_id, trx_date)` | Hitung stok, cek saldo berjalan, riwayat per barang (US-10) |
| `stock_transactions` | `(trx_date, id)` | Filter rentang tanggal dan urutan riwayat |
| `stock_transactions` | `(created_at, id)` | 10 transaksi terakhir di dashboard |

Index untuk `items(category)` sengaja tidak dibuat. Dengan 10–20 barang, full scan lebih murah daripada memelihara index.

## DDL

DDL ini adalah acuan untuk migrasi. Semua constraint di atas berasal dari sini.

Database bernama **`mini_inventory`**, yaitu satu file `mini_inventory.db` (default `backend/data/`). SQLite tidak punya `CREATE DATABASE`: file dibuat saat pertama kali dibuka. DDL ini diterapkan di dua tempat yang harus selalu sama (dijaga oleh test `backend/src/db/init.test.ts`):

| File | Dipakai untuk |
|------|---------------|
| `backend/migrations/001_init.sql` | Dijalankan otomatis saat backend start (`PRAGMA user_version`) |
| `backend/src/db/init/00-test-db.sql` | Menyiapkan file database: encoding, WAL, foreign key |
| `backend/src/db/init/01-schema.sql` | Skema lengkap untuk database baru (`npm run db:init`); menyetel `user_version` agar migrasi tidak dijalankan ulang |
| `backend/src/db/init/02-seed.sql` | Data contoh: 1 user, 20 barang, stok awal dan beberapa transaksi |

```sql
PRAGMA foreign_keys = ON;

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
```
