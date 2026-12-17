-- 02-seed.sql — data contoh untuk database "mini_inventory" (toko alat tulis kecil).
-- Jalankan setelah 01-schema.sql pada database kosong.
--
-- Isi: 1 user, 20 barang (1 nonaktif), stok awal sebagai ADJUST "Stok awal" (docs/erd.md),
-- lalu beberapa transaksi masuk/keluar 1–16 Des 2026. Semua transaksi lolos trigger
-- stok-tidak-minus. Hasil akhir yang sengaja dibuat:
--   - stok menipis (aktif, min > 0, stok <= min): BRG-002, BRG-005, BRG-007, BRG-009, BRG-015
--   - stok habis: BRG-009
--   - tidak dipantau (min_stock = 0): BRG-010
--   - nonaktif: BRG-020

-- User pencatat transaksi seed. password_hash SENGAJA bukan hash bcrypt yang valid,
-- jadi akun ini tidak bisa dipakai login sampai password diset lewat perintah setup
-- (belum dibuat). Dengan begitu tidak ada password bawaan yang ikut ter-commit.
INSERT INTO users (id, username, password_hash) VALUES
  (1, 'admin', '!belum-diset');

INSERT INTO items (id, sku, name, category, rack_location, min_stock, is_active, created_at, updated_at) VALUES
  ( 1, 'BRG-001', 'Pulpen Hitam',          'ATK',          'R1-A', 10, 1, '2026-12-01T01:00:00.000Z', '2026-12-01T01:00:00.000Z'),
  ( 2, 'BRG-002', 'Pulpen Biru',           'ATK',          'R1-A', 10, 1, '2026-12-01T01:00:00.000Z', '2026-12-01T01:00:00.000Z'),
  ( 3, 'BRG-003', 'Pensil 2B',             'ATK',          'R1-B', 12, 1, '2026-12-01T01:00:00.000Z', '2026-12-01T01:00:00.000Z'),
  ( 4, 'BRG-004', 'Penghapus',             'ATK',          'R1-B',  5, 1, '2026-12-01T01:00:00.000Z', '2026-12-01T01:00:00.000Z'),
  ( 5, 'BRG-005', 'Penggaris 30 cm',       'ATK',          'R1-C',  3, 1, '2026-12-01T01:00:00.000Z', '2026-12-01T01:00:00.000Z'),
  ( 6, 'BRG-006', 'Buku Tulis 38 Lembar',  'Kertas',       'R2-A', 20, 1, '2026-12-01T01:00:00.000Z', '2026-12-01T01:00:00.000Z'),
  ( 7, 'BRG-007', 'Buku Tulis 58 Lembar',  'Kertas',       'R2-A', 20, 1, '2026-12-01T01:00:00.000Z', '2026-12-01T01:00:00.000Z'),
  ( 8, 'BRG-008', 'Kertas HVS A4 70gr',    'Kertas',       'R2-B',  5, 1, '2026-12-01T01:00:00.000Z', '2026-12-01T01:00:00.000Z'),
  ( 9, 'BRG-009', 'Kertas HVS F4 70gr',    'Kertas',       'R2-B',  5, 1, '2026-12-01T01:00:00.000Z', '2026-12-01T01:00:00.000Z'),
  (10, 'BRG-010', 'Amplop Coklat',         'Kertas',       'R2-C',  0, 1, '2026-12-01T01:00:00.000Z', '2026-12-01T01:00:00.000Z'),
  (11, 'BRG-011', 'Map Plastik Kancing',   'ATK',          'R1-C', 10, 1, '2026-12-01T01:00:00.000Z', '2026-12-01T01:00:00.000Z'),
  (12, 'BRG-012', 'Lakban Bening',         'Perlengkapan', 'R3-A',  6, 1, '2026-12-01T01:00:00.000Z', '2026-12-01T01:00:00.000Z'),
  (13, 'BRG-013', 'Lem Kertas Cair',       'ATK',          'R1-D',  6, 1, '2026-12-01T01:00:00.000Z', '2026-12-01T01:00:00.000Z'),
  (14, 'BRG-014', 'Gunting Sedang',        'Perlengkapan', 'R3-A',  2, 1, '2026-12-01T01:00:00.000Z', '2026-12-01T01:00:00.000Z'),
  (15, 'BRG-015', 'Stapler Kecil',         'Perlengkapan', 'R3-B',  2, 1, '2026-12-01T01:00:00.000Z', '2026-12-01T01:00:00.000Z'),
  (16, 'BRG-016', 'Isi Staples No. 10',    'Perlengkapan', 'R3-B', 10, 1, '2026-12-01T01:00:00.000Z', '2026-12-01T01:00:00.000Z'),
  (17, 'BRG-017', 'Tinta Printer Hitam',   'Printer',      'R4-A',  3, 1, '2026-12-01T01:00:00.000Z', '2026-12-01T01:00:00.000Z'),
  (18, 'BRG-018', 'Tinta Printer Warna',   'Printer',      'R4-A',  3, 1, '2026-12-01T01:00:00.000Z', '2026-12-01T01:00:00.000Z'),
  (19, 'BRG-019', 'Spidol Papan Tulis',    'ATK',          'R1-D',  8, 1, '2026-12-01T01:00:00.000Z', '2026-12-01T01:00:00.000Z'),
  (20, 'BRG-020', 'Kalkulator Saku',       'Elektronik',   'R4-B',  1, 0, '2026-12-01T01:00:00.000Z', '2026-12-01T01:00:00.000Z');

-- Stok awal (ADJUST, note wajib). BRG-019 tidak punya stok awal; stoknya datang lewat IN.
INSERT INTO stock_transactions (item_id, user_id, type, qty_delta, trx_date, note, created_at) VALUES
  ( 1, 1, 'ADJUST',  48, '2026-12-01', 'Stok awal', '2026-12-01T02:00:00.000Z'),
  ( 2, 1, 'ADJUST',  36, '2026-12-01', 'Stok awal', '2026-12-01T02:00:00.000Z'),
  ( 3, 1, 'ADJUST',  60, '2026-12-01', 'Stok awal', '2026-12-01T02:00:00.000Z'),
  ( 4, 1, 'ADJUST',  25, '2026-12-01', 'Stok awal', '2026-12-01T02:00:00.000Z'),
  ( 5, 1, 'ADJUST',  10, '2026-12-01', 'Stok awal', '2026-12-01T02:00:00.000Z'),
  ( 6, 1, 'ADJUST', 100, '2026-12-01', 'Stok awal', '2026-12-01T02:00:00.000Z'),
  ( 7, 1, 'ADJUST',  80, '2026-12-01', 'Stok awal', '2026-12-01T02:00:00.000Z'),
  ( 8, 1, 'ADJUST',  12, '2026-12-01', 'Stok awal', '2026-12-01T02:00:00.000Z'),
  ( 9, 1, 'ADJUST',   6, '2026-12-01', 'Stok awal', '2026-12-01T02:00:00.000Z'),
  (10, 1, 'ADJUST', 200, '2026-12-01', 'Stok awal', '2026-12-01T02:00:00.000Z'),
  (11, 1, 'ADJUST',  40, '2026-12-01', 'Stok awal', '2026-12-01T02:00:00.000Z'),
  (12, 1, 'ADJUST',  24, '2026-12-01', 'Stok awal', '2026-12-01T02:00:00.000Z'),
  (13, 1, 'ADJUST',  18, '2026-12-01', 'Stok awal', '2026-12-01T02:00:00.000Z'),
  (14, 1, 'ADJUST',   8, '2026-12-01', 'Stok awal', '2026-12-01T02:00:00.000Z'),
  (15, 1, 'ADJUST',   5, '2026-12-01', 'Stok awal', '2026-12-01T02:00:00.000Z'),
  (16, 1, 'ADJUST',  50, '2026-12-01', 'Stok awal', '2026-12-01T02:00:00.000Z'),
  (17, 1, 'ADJUST',   6, '2026-12-01', 'Stok awal', '2026-12-01T02:00:00.000Z'),
  (18, 1, 'ADJUST',   4, '2026-12-01', 'Stok awal', '2026-12-01T02:00:00.000Z'),
  (20, 1, 'ADJUST',   3, '2026-12-01', 'Stok awal', '2026-12-01T02:00:00.000Z');

-- Pergerakan stok. Urut tanggal agar mudah dibaca; trigger tetap mengecek saldo berjalan.
INSERT INTO stock_transactions (item_id, user_id, type, qty_delta, trx_date, note, created_at) VALUES
  (19, 1, 'IN',   24, '2026-12-03', 'Kiriman supplier', '2026-12-03T03:00:00.000Z'),
  ( 1, 1, 'OUT', -30, '2026-12-05', 'Terjual',          '2026-12-05T03:00:00.000Z'),
  ( 6, 1, 'OUT', -45, '2026-12-06', 'Terjual',          '2026-12-06T03:00:00.000Z'),
  (12, 1, 'OUT', -10, '2026-12-07', 'Terpakai',         '2026-12-07T03:00:00.000Z'),
  ( 8, 1, 'OUT',  -4, '2026-12-08', 'Terjual',          '2026-12-08T03:00:00.000Z'),
  ( 2, 1, 'OUT', -28, '2026-12-09', 'Terjual',          '2026-12-09T03:00:00.000Z'),
  ( 3, 1, 'OUT', -20, '2026-12-10', 'Terjual',          '2026-12-10T03:00:00.000Z'),
  (17, 1, 'IN',    6, '2026-12-10', 'Kiriman supplier', '2026-12-10T03:30:00.000Z'),
  ( 6, 1, 'IN',   50, '2026-12-11', 'Kiriman supplier', '2026-12-11T03:00:00.000Z'),
  (19, 1, 'OUT', -10, '2026-12-11', 'Terjual',          '2026-12-11T03:30:00.000Z'),
  ( 5, 1, 'OUT',  -8, '2026-12-12', 'Terjual',          '2026-12-12T03:00:00.000Z'),
  ( 7, 1, 'OUT', -64, '2026-12-13', 'Terjual',          '2026-12-13T03:00:00.000Z'),
  ( 9, 1, 'OUT',  -6, '2026-12-14', 'Terjual',          '2026-12-14T03:00:00.000Z'),
  (11, 1, 'OUT', -15, '2026-12-15', 'Terjual',          '2026-12-15T03:00:00.000Z'),
  (17, 1, 'OUT',  -4, '2026-12-15', 'Terpakai',         '2026-12-15T03:30:00.000Z'),
  (15, 1, 'OUT',  -3, '2026-12-16', 'Terjual',          '2026-12-16T03:00:00.000Z');
