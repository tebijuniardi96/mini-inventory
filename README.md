# Mini Inventory

Aplikasi web lokal untuk mencatat barang masuk dan keluar di toko kecil. Stok setiap barang **dihitung otomatis** dari riwayat transaksi, tidak pernah diketik manual.

- **Dashboard:** jumlah barang aktif, barang yang stoknya menipis, daftar yang perlu restok, dan 10 transaksi terakhir.
- **Inventaris:** daftar barang beserta stok dan lokasi rak, tambah barang baru (dengan stok awal), serta catat barang masuk, keluar, atau penyesuaian.
- **Riwayat:** semua transaksi dengan filter barang, jenis, dan tanggal.
- **Ekspor CSV** daftar stok dan riwayat transaksi, siap dibuka di Excel.
- Satu akun login. Database berupa satu file SQLite di komputer Anda.

Dokumen acuan: [PRD](docs/prd.md) · [ERD](docs/erd.md) · [Kontrak API](docs/api-contract.md)

---

## Kebutuhan

- **Node.js 22.12 atau lebih baru** (dikembangkan dengan Node 26), beserta npm.
- Windows, macOS, atau Linux. Tidak perlu memasang server database atau compiler C++.

Cek versi:

```powershell
node -v
```

## Instalasi pertama kali

Jalankan dari folder proyek.

**1. Pasang dependensi**

```powershell
npm install
```

**2. Buat file konfigurasi**

```powershell
Copy-Item .env.example .env
```

Buka `.env`, lalu ganti `SESSION_SECRET` dengan string acak. Perintah ini membuatkan satu:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

**3. Buat database**

Dengan data contoh (20 barang alat tulis dan riwayatnya), cocok untuk mencoba:

```powershell
npm run db:init
```

Atau database kosong untuk dipakai sungguhan:

```powershell
npm run db:init -- --no-seed
```

Database dibuat di `backend/data/mini_inventory.db`.

**4. Set password akun admin**

Password diketik tanpa ditampilkan dan diminta dua kali (minimal 8 karakter):

```powershell
npm run user:password -- admin
```

**5. Jalankan aplikasi**

```powershell
npm run dev
```

Buka **http://localhost:5173**, lalu masuk dengan username `admin` dan password dari langkah 4.
Hentikan aplikasi dengan **Ctrl+C** di terminal.

## Cara pakai singkat

| Ingin… | Caranya |
|---|---|
| Menambah barang baru | **Inventaris** → isi form *Tambah barang*. Isi *Stok awal* bila barang sudah ada di rak. |
| Mencatat barang datang | Tombol **Masuk** di kartu barang. |
| Mencatat barang terjual/terpakai | Tombol **Keluar** di kartu barang (nonaktif jika stok 0). |
| Mengoreksi stok (hasil hitung fisik, salah input) | Tombol **Masuk** atau **Keluar** → ubah *Jenis* menjadi **Penyesuaian**, isi perubahan (mis. `-2`) dan alasannya. |
| Melihat atau mengunduh riwayat | **Riwayat** → atur filter → **Unduh CSV**. |
| Mengunduh daftar stok | **Inventaris** → **Unduh CSV** di atas daftar barang. |

Aturan yang perlu diketahui:

- **Transaksi tidak bisa diubah atau dihapus.** Kesalahan dikoreksi dengan transaksi *Penyesuaian*, sehingga riwayatnya tetap utuh.
- **Stok tidak boleh minus pada tanggal mana pun.** Transaksi boleh diisi mundur, tetapi akan ditolak bila membuat stok pada tanggal itu, atau sesudahnya, menjadi minus. Pesan error menyebut tanggal yang bermasalah.
- **Stok menipis** berarti stok ≤ stok minimum. Barang dengan stok minimum 0 tidak dipantau.
- Barang tidak bisa dihapus, hanya **dinonaktifkan**. Riwayatnya tetap tersimpan.

## Backup dan restore

Semua data (barang, transaksi, akun, sesi login) ada di satu file: **`backend/data/mini_inventory.db`**.

### Backup

1. **Hentikan aplikasi** (Ctrl+C), supaya file tidak sedang ditulis.
2. Salin file database ke tempat aman, misalnya flashdisk atau folder cloud. Kalau di folder yang sama ada `mini_inventory.db-wal` atau `mini_inventory.db-shm`, salin juga ketiganya bersama-sama.

Contoh di PowerShell, menyalin ke folder `D:\backup-inventory` dengan tanggal di nama file:

```powershell
$tujuan = "D:\backup-inventory\$(Get-Date -Format yyyy-MM-dd)"; New-Item -ItemType Directory -Force $tujuan | Out-Null; Copy-Item backend\data\mini_inventory.db* $tujuan
```

Lakukan secara rutin, misalnya setiap akhir hari atau sebelum stock opname.

### Restore

1. **Hentikan aplikasi.**
2. Hapus `mini_inventory.db-wal` dan `mini_inventory.db-shm` yang ada di `backend\data` (jika ada). **Jangan lewati langkah ini**: file itu milik database lama, dan kalau dibiarkan, perubahan sesudah backup bisa ikut kembali tanpa peringatan.
3. Salin file backup ke `backend\data\mini_inventory.db` (dan file `-wal`/`-shm` dari backup yang sama, jika ikut dibackup).
4. Jalankan lagi `npm run dev`, lalu login ulang.

## Perintah

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Menjalankan backend (port 3100) dan frontend (port 5173) sekaligus |
| `npm run db:init` | Membuat database baru dengan data contoh |
| `npm run db:init -- --no-seed` | Membuat database baru yang kosong |
| `npm run db:init -- --force` | Membuat ulang database. **Semua data lama hilang.** |
| `npm run user:password -- admin` | Menyetel atau mengganti password (user dibuat jika belum ada) |
| `npm run test` | Menjalankan semua test backend dan frontend |
| `npm run typecheck` | Memeriksa TypeScript |
| `npm run build` | Build produksi |

## Konfigurasi (`.env`)

| Variabel | Default | Keterangan |
|---|---|---|
| `PORT` | `3100` | Port backend. Frontend ikut memakai nilai ini untuk meneruskan `/api`. |
| `TZ` | `Asia/Jakarta` | Zona waktu toko; menentukan "hari ini" untuk tanggal transaksi. |
| `DATABASE_PATH` | `./data/mini_inventory.db` | Lokasi file database, relatif terhadap folder `backend/`. |
| `SESSION_SECRET` | (contoh) | String acak untuk cookie login. Mengubahnya membuat semua sesi harus login ulang. |
| `VITE_API` | `http` | `http` = backend sungguhan. `mock` = data contoh di browser tanpa backend (login `admin` / `admin123`), untuk mencoba tampilan saja. |
| `NODE_ENV` | `development` | Di `production`, `SESSION_SECRET` wajib minimal 32 karakter. |

File `.env` berisi rahasia: jangan dibagikan dan jangan di-commit.

## Docker (opsional)

Untuk menjalankan aplikasi di container tanpa memasang Node.js:

```powershell
docker compose up
```

Buka http://localhost:5173. Database disimpan di volume Docker `db-data` dan awalnya kosong, jadi buat akun admin dulu dari terminal lain:

```powershell
docker compose exec app npm run user:password -- admin
```

`docker compose down -v` **menghapus database** beserta volumenya.

## Pemecahan masalah

| Masalah | Penyebab dan solusi |
|---|---|
| `Port 3100 sudah dipakai proses lain` | Hentikan aplikasi lain itu, atau ganti `PORT` di `.env`. |
| `Database sudah ada: … Pakai --force …` | `db:init` tidak menimpa database yang ada. Pakai `--force` hanya bila memang ingin menghapus semua data. |
| Lupa password | Jalankan lagi `npm run user:password -- admin`. |
| Login ditolak "Terlalu banyak percobaan" | Setelah 5 kali salah, tunggu 1 menit. |
| Halaman kosong setelah memperbarui dependensi | Hentikan aplikasi, hapus folder `frontend\node_modules\.vite`, lalu jalankan lagi. |

## Struktur proyek

```
backend/    Express + TypeScript + SQLite (better-sqlite3)
  migrations/       skema database (dijalankan otomatis saat start)
  src/db/init/      SQL untuk db:init: pengaturan, skema, data contoh
  src/routes/       endpoint /api (validasi input dengan Zod)
  src/services/     logika bisnis (stok, transaksi, login)
frontend/   Vite + React + TypeScript + Tailwind + shadcn/ui
  src/api/          klien HTTP, tipe data, dan data contoh (mock)
  src/features/     halaman: auth, dashboard, inventory, transactions
docs/       PRD, ERD, dan kontrak API — acuan semua perubahan
```
