-- 00-test-db.sql — menyiapkan database SQLite "mini_inventory".
--
-- SQLite tidak punya CREATE DATABASE: database adalah satu file (mini_inventory.db),
-- dan file itu dibuat otomatis saat pertama kali dibuka. File ini menyetel pengaturan
-- yang harus ada sebelum tabel dibuat. Jalankan lewat:
--
--   npm run db:init            (dari root; membuat backend/data/mini_inventory.db)
--
-- Urutan: 00-test-db.sql → 01-schema.sql → 02-seed.sql. Jangan dijalankan di dalam transaksi.

-- Encoding hanya bisa diset sebelum ada tabel.
PRAGMA encoding = 'UTF-8';

-- WAL: baca dan tulis tidak saling mengunci (diabaikan untuk database :memory:).
PRAGMA journal_mode = WAL;

-- Wajib di setiap koneksi (docs/erd.md); backend juga menyetelnya saat start.
PRAGMA foreign_keys = ON;

-- Pemeriksaan ringan bahwa database bisa dibuka dan dipakai.
SELECT 'mini_inventory' AS database_name, sqlite_version() AS sqlite_version;
