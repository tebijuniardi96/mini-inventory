# PRD — Mini Inventory

**Versi:** 0.2 (MVP) · **Tanggal:** 2026-12-17 · **Status:** Draft

Dokumen terkait: [erd.md](erd.md) (skema database) · [api-contract.md](api-contract.md) (kontrak REST API)

> **Perubahan v0.2:**
> - Stok tidak boleh minus di tanggal mana pun, bukan hanya di total akhir.
> - `stok minimum = 0` berarti barang tidak dipantau.
> - Stok menipis hanya dihitung untuk barang aktif.
> - Tanggal transaksi memakai tanggal lokal toko.
> - Stok awal dicatat sebagai Penyesuaian.
> - Stok tidak disimpan sebagai kolom, selalu dihitung dari riwayat transaksi.

## 1. Ringkasan

Mini Inventory adalah web app lokal untuk sebuah toko kecil. Aplikasi ini mencatat barang masuk dan keluar, dan stok setiap barang dihitung otomatis dari riwayat transaksi. Aplikasi dibangun dengan Node.js dan SQLite, dipakai oleh satu pengguna, dan menangani skala kecil: sekitar 10–20 barang dalam satu gudang yang dibagi ke beberapa lokasi rak.

## 2. Tujuan

- **Stok selalu akurat dan dapat ditelusuri.** Stok tidak pernah diketik manual. Nilainya selalu sama dengan total barang masuk dikurangi total keluar, ditambah atau dikurangi penyesuaian.
- **Pencatatan cepat.** Satu transaksi masuk atau keluar bisa dicatat dalam waktu kurang dari 30 detik.
- **Peringatan stok menipis.** Pemilik toko langsung tahu barang aktif mana yang stoknya di bawah atau sama dengan stok minimum. Peringatan ini hanya berlaku untuk barang yang stok minimumnya lebih dari 0.
- **Riwayat utuh.** Transaksi tidak dihapus atau diubah. Koreksi dilakukan lewat transaksi penyesuaian, sehingga jejaknya tetap terlihat.
- **Sederhana dijalankan.** Aplikasi cukup dijalankan dengan `npm start` di satu komputer, tanpa server database terpisah.

### Metrik keberhasilan

- Stok yang tampil di aplikasi sama dengan hasil hitung fisik saat stock opname. Selisih yang ada dapat dijelaskan dari riwayat transaksi.
- Pengguna tidak lagi memakai catatan kertas atau spreadsheet terpisah untuk stok.

## 3. Pengguna

**Pemilik/pengelola toko kecil** (satu akun). Pengguna ini mengelola daftar barang, mencatat barang datang dari supplier dan barang keluar karena terjual atau terpakai, lalu memantau stok yang menipis.

## 4. User Story

| ID | Sebagai pemilik toko, saya ingin… | Agar… | Kriteria penerimaan |
|----|-----------------------------------|-------|---------------------|
| US-01 | login dengan username dan password | data toko tidak bisa diakses sembarang orang | Halaman lain tidak bisa dibuka tanpa login. Password disimpan dalam bentuk hash. Ada tombol logout. |
| US-02 | menambah barang baru (SKU, nama, kategori, lokasi rak, stok minimum) | barang bisa mulai dicatat transaksinya | SKU wajib dan unik (tidak membedakan huruf besar-kecil). Nama wajib. Stok minimum ≥ 0, dan nilai 0 berarti barang tidak dipantau. Stok awal barang baru = 0. Untuk mengisi stok awal, catat Penyesuaian dengan alasan "Stok awal". |
| US-03 | mengubah data barang | informasi barang tetap benar, misalnya saat pindah rak | Semua atribut bisa diubah kecuali stok. SKU tetap harus unik. |
| US-04 | menonaktifkan barang yang tidak dijual lagi | daftar tetap rapi tanpa menghilangkan riwayat | Barang nonaktif tidak muncul di pilihan transaksi. Riwayatnya tetap tersimpan. |
| US-05 | mencatat barang masuk (tanggal, jumlah, keterangan) | stok bertambah sesuai barang yang datang | Jumlah harus bilangan bulat > 0. Stok langsung bertambah. |
| US-06 | mencatat barang keluar (tanggal, jumlah, keterangan) | stok berkurang sesuai barang yang terjual atau terpakai | Transaksi ditolak jika membuat stok minus pada tanggal transaksi atau tanggal mana pun sesudahnya. Pesan error menyebut tanggal saat stok tidak cukup dan jumlah yang tersedia pada tanggal itu. |
| US-07 | mencatat penyesuaian stok (+/−) beserta alasannya | selisih hasil hitung fisik atau salah input bisa dikoreksi tanpa menghapus riwayat | Alasan wajib diisi. Jumlah bukan 0. Penyesuaian minus mengikuti aturan yang sama dengan barang keluar (US-06). |
| US-08 | melihat daftar stok terkini beserta lokasi rak | saya tahu jumlah dan letak setiap barang | Tabel menampilkan SKU, nama, kategori, rak, stok, dan stok minimum. Bisa dicari berdasarkan SKU/nama dan difilter per kategori. |
| US-09 | melihat penanda barang yang stoknya menipis | saya bisa segera restok | Barang **aktif** dengan stok minimum > 0 dan stok ≤ stok minimum ditandai jelas dan bisa difilter. Barang dengan stok minimum 0 dan barang nonaktif tidak pernah ditandai. |
| US-10 | melihat riwayat transaksi per barang dan untuk semua barang | saya bisa menelusuri asal-usul angka stok | Daftar transaksi bisa difilter per rentang tanggal, barang, dan jenis (masuk/keluar/penyesuaian). |
| US-11 | mengekspor daftar stok dan riwayat transaksi ke CSV | saya bisa membukanya di Excel atau menyimpan arsip | File CSV mengikuti filter yang sedang aktif dan bisa dibuka di Excel. |

## 5. Fitur MVP

### 5.1 Autentikasi
- Login dan logout untuk satu akun.
- Akun pertama dibuat lewat seed (`npm run db:init`), lalu password-nya diset dengan perintah setup `npm run user:password -- admin` (minimal 8 karakter). Perintah yang sama dipakai untuk mengganti password.
- Sesi berbasis cookie. Password di-hash dengan bcrypt.

### 5.2 Master barang
- Atribut: **SKU** (unik), **nama barang**, **kategori**, **lokasi rak**, **stok minimum**, dan status aktif/nonaktif.
- **Stok** ditampilkan sebagai nilai hasil perhitungan dan tidak bisa diedit langsung.
- Kategori dan lokasi rak berupa teks bebas dengan saran isian dari nilai yang sudah ada.

### 5.3 Transaksi stok
- Jenis transaksi: **Masuk**, **Keluar**, **Penyesuaian**.
- Setiap transaksi mencatat satu barang dengan tanggal, jumlah (bilangan bulat), keterangan, dan waktu dicatat.
- Transaksi hanya bisa dicatat untuk barang aktif.
- Aturan:
  - **Stok tidak boleh minus di tanggal mana pun.** Karena tanggal boleh diisi mundur, barang keluar atau penyesuaian minus bertanggal D dicek terhadap saldo berjalan di setiap tanggal ≥ D, bukan hanya total akhir. Contoh yang ditolak: tanggal 10 masuk 5, lalu dicatat keluar 3 bertanggal 5. Total akhirnya memang 2, tetapi saldo pada tanggal 5 menjadi −3. Saldo dihitung per akhir hari, jadi transaksi pada tanggal yang sama dianggap terjadi bersamaan.
  - Transaksi bersifat *append-only*: tidak bisa diedit atau dihapus. Kesalahan dikoreksi dengan transaksi penyesuaian.
  - Pengecekan stok dan penyimpanan transaksi dijalankan dalam satu transaksi database (atomik). Database juga menegakkan aturan stok tidak minus sebagai pengaman terakhir.

### 5.4 Perhitungan stok
- `stok = Σ masuk − Σ keluar ± Σ penyesuaian` untuk setiap barang.
- Stok **tidak disimpan sebagai kolom**. Stok selalu dihitung dengan query agregat dari riwayat transaksi, sehingga tidak mungkin berbeda dari riwayatnya. Pada skala 10–20 barang, cara ini cukup cepat.

### 5.5 Tampilan dan laporan
- **Dashboard ringkas:** jumlah barang aktif, jumlah barang aktif dengan stok menipis, dan 10 transaksi yang terakhir **dicatat** (termasuk yang bertanggal mundur).
- **Daftar stok:** pencarian, filter kategori, filter stok menipis.
- **Riwayat transaksi:** filter rentang tanggal, barang, dan jenis transaksi.
- **Ekspor CSV** untuk daftar stok dan riwayat transaksi.

### 5.6 Teknis
- Backend: Node.js + Express + TypeScript dengan SQLite (better-sqlite3), disimpan dalam satu file database lokal.
- Frontend: Vite + React + TypeScript + Tailwind CSS + shadcn/ui. Saat development, Vite meneruskan `/api` ke backend.
- Antarmuka web sederhana yang responsif dan bisa dipakai di browser desktop.
- Docker Compose bersifat opsional, untuk menjalankan aplikasi di container tanpa memasang Node.js. Database tetap SQLite dan disimpan di volume.
- Validasi input dilakukan di server.
- Backup cukup dengan menyalin file database (didokumentasikan di README).

## 6. Di Luar Cakupan (MVP)

- Multi-pengguna, peran/hak akses, dan jejak audit per pengguna.
- Multi-gudang atau multi-cabang.
- Satu transaksi berisi banyak barang (faktur atau dokumen multi-item).
- Harga beli/jual, HPP, nilai persediaan, dan laporan keuangan.
- Master data supplier/pelanggan, purchase order, dan sales order.
- Barcode/QR, baik scan maupun cetak label.
- Satuan ganda dan konversi satuan (misalnya box ↔ pcs).
- Batch/lot, tanggal kedaluwarsa, dan nomor seri.
- Notifikasi eksternal (email/WhatsApp) untuk stok menipis.
- Impor data massal dari Excel/CSV.
- Aplikasi mobile native, mode offline/sinkronisasi, dan deployment cloud.
- Edit atau hapus transaksi yang sudah tersimpan.

## 7. Asumsi & Pertanyaan Terbuka

- Jumlah stok selalu bilangan bulat karena tidak ada satuan desimal seperti kg.
- Tanggal transaksi boleh diisi mundur (backdate), tetapi tidak boleh lebih dari hari ini. "Hari ini" dihitung menurut **zona waktu lokal toko** (default `Asia/Jakarta`), bukan UTC.
- *Diputuskan (v0.2):* stok awal saat mulai memakai aplikasi dicatat sebagai transaksi **Penyesuaian** dengan alasan "Stok awal". Tidak ada fitur atau kolom khusus.
