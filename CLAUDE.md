# Mini Inventory — Fullstack

## Struktur
- frontend/  React + shadcn/ui (5173)
- backend/   Express + SQLite via better-sqlite3 (3100)
- docs/      prd, erd, api-contract ← ACUAN

## Perintah
- npm run dev        → frontend + backend (concurrently)
- npm run test       → test kedua sisi (Vitest)
- npm run typecheck  → TypeScript kedua sisi
- npm run build      → build produksi kedua sisi
- npm run db:init    → buat backend/data/mini_inventory.db dari backend/src/db/init (00→01→02 seed); `-- --force` membuat ulang (hapus data), `-- --no-seed` tanpa data contoh
- npm run user:password -- admin → set/ganti password (diketik tersembunyi; user seed belum bisa login sebelum ini)
- docker compose up  → opsional, app di container; DB tetap SQLite di volume
- Konfigurasi: salin .env.example → .env di root; backend membacanya otomatis
- Frontend: VITE_API=http (default, backend sungguhan) atau mock (data contoh di browser, admin/admin123); semua UI memakai prop `api: InventoryApi`
- Panduan pemakai (instalasi, backup): README.md
- Port backend diatur PORT (default 3100; 3000 sering dipakai proyek lain); Vite ikut memakai PORT untuk proxy /api

## Catatan lingkungan
- TypeScript 7: opsi baseUrl sudah dihapus, cukup pakai paths
- npm membatasi install script; paket native baru perlu `npm install-scripts approve <pkg>`
- better-sqlite3 dipatok ^12 (ada biner prebuilt; v13 wajib kompilasi C++)

## Aturan umum
- Ikuti @docs/erd.md & @docs/api-contract.md
- Ubah dokumen dulu, baru kode
- Jumlah stok = integer; stok tidak pernah disimpan, selalu SUM(qty_delta)
- Transaksi stok append-only: tidak ada edit/hapus, koreksi lewat ADJUST
- Teks UI & error: Bahasa Indonesia
- Jangan baca/commit .env
- Fungsi/komponen baru wajib ada test
