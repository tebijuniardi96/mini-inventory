# Kontrak REST API — Mini Inventory

Turunan dari [prd.md](prd.md) v0.2 dan [erd.md](erd.md).

## 1. Konvensi umum

| Hal | Ketentuan |
|-----|-----------|
| Base URL | `http://localhost:3100/api` (port diatur env `PORT`; dari frontend cukup `/api` lewat proxy Vite) |
| Format | JSON (`Content-Type: application/json; charset=utf-8`), kecuali endpoint ekspor CSV |
| Nama field | `snake_case`, sama dengan kolom ERD |
| Autentikasi | Sesi cookie (`sid`, `HttpOnly`, `SameSite=Lax`, berlaku 8 jam). Semua endpoint kecuali `POST /auth/login` wajib login. |
| Proteksi CSRF | Request yang mengubah data (`POST`/`PATCH`) wajib memakai `Content-Type: application/json`. Form HTML dari situs lain tidak bisa mengirim header ini tanpa preflight CORS, dan server tidak mengaktifkan CORS. |
| Tanggal transaksi | `trx_date` dalam format `YYYY-MM-DD`, berupa tanggal lokal toko. Zona waktu diatur lewat env `TZ` (default `Asia/Jakarta`). |
| Timestamp | `created_at` / `updated_at` dalam ISO-8601 UTC, misalnya `2026-12-17T02:44:49.495Z` |
| Bilangan | Semua jumlah stok berupa bilangan bulat. Nilai pecahan atau string ditolak (`422`). |
| Boolean | JSON `true`/`false`. Kolom DB `0/1` dikonversi oleh server. |
| Trim | Server melakukan trim pada semua field teks sebelum validasi. String yang kosong setelah di-trim diperlakukan sebagai `null` untuk field opsional, dan ditolak untuk field wajib. |

### 1.1 Format error

Semua error memakai bentuk yang sama:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Data tidak valid.",
    "details": [
      { "field": "sku", "message": "SKU wajib diisi." }
    ]
  }
}
```

`details` bersifat opsional. Isinya berupa array untuk error per field, atau objek untuk error bisnis.

| HTTP | `code` | Kapan |
|------|--------|-------|
| 400 | `BAD_REQUEST` | JSON rusak, atau `Content-Type` bukan JSON pada request yang mengubah data |
| 401 | `UNAUTHENTICATED` | Belum login atau sesi kedaluwarsa |
| 401 | `INVALID_CREDENTIALS` | Username atau password salah |
| 404 | `NOT_FOUND` | Resource tidak ada |
| 405 | `METHOD_NOT_ALLOWED` | Mencoba mengubah atau menghapus transaksi, atau menghapus barang |
| 409 | `SKU_ALREADY_EXISTS` | SKU sudah dipakai (tidak membedakan huruf besar-kecil) |
| 422 | `VALIDATION_ERROR` | Field tidak valid |
| 422 | `INSUFFICIENT_STOCK` | Transaksi akan membuat stok minus pada tanggal transaksi atau tanggal sesudahnya |
| 422 | `ITEM_INACTIVE` | Mencatat transaksi untuk barang nonaktif |
| 429 | `RATE_LIMITED` | Lebih dari 5 kali gagal login dalam 1 menit |
| 500 | `INTERNAL_ERROR` | Kesalahan server yang tidak terduga (detail tidak dikirim ke klien) |

### 1.2 Pagination

Hanya `GET /transactions` yang dipaginasi. Daftar barang selalu dikirim utuh karena jumlahnya hanya 10–20.

- Query: `page` (default `1`), `page_size` (default `50`, maksimum `200`).
- Respons:

```json
{
  "data": [ ... ],
  "meta": { "page": 1, "page_size": 50, "total": 132 }
}
```

## 2. Objek

### 2.1 `Item`

```json
{
  "id": 1,
  "sku": "BRG-01",
  "name": "Pulpen Hitam",
  "category": "ATK",
  "rack_location": "R1-A",
  "min_stock": 3,
  "is_active": true,
  "stock": 2,
  "is_low_stock": true,
  "created_at": "2026-12-17T02:00:00.000Z",
  "updated_at": "2026-12-17T02:44:49.509Z"
}
```

- `stock` dan `is_low_stock` dihitung dari view `v_item_stock` dan **read-only**. Jika dikirim di request, server mengabaikannya.
- `is_low_stock` bernilai `true` jika barang aktif, `min_stock > 0`, dan `stock ≤ min_stock`.

**Validasi input:**

| Field | Wajib | Aturan |
|-------|-------|--------|
| `sku` | ya | 1–32 karakter, unik (tidak membedakan huruf besar-kecil) |
| `name` | ya | 1–100 karakter |
| `category` | tidak | ≤ 50 karakter atau `null` |
| `rack_location` | tidak | ≤ 50 karakter atau `null` |
| `min_stock` | tidak | Bilangan bulat 0–1.000.000, default `0` |
| `is_active` | tidak | Boolean, default `true` |

### 2.2 `Transaction`

```json
{
  "id": 17,
  "item": { "id": 1, "sku": "BRG-01", "name": "Pulpen Hitam" },
  "type": "OUT",
  "quantity": 3,
  "qty_delta": -3,
  "trx_date": "2026-12-16",
  "note": "Terjual",
  "created_at": "2026-12-17T03:10:00.000Z"
}
```

- `quantity` adalah jumlah absolut, untuk ditampilkan. `qty_delta` adalah nilai bertanda yang tersimpan di DB.
- `user_id` tidak dikirim di respons. Kolom ini hanya persiapan multi-user (lihat ERD).

**Input dan pemetaan ke `qty_delta`:**

| `type` | `quantity` yang dikirim | `qty_delta` tersimpan | `note` |
|--------|-------------------------|-----------------------|--------|
| `IN` | Bilangan bulat > 0 | `+quantity` | Opsional |
| `OUT` | Bilangan bulat > 0 | `−quantity` | Opsional |
| `ADJUST` | Bilangan bulat ≠ 0, **bertanda** (misalnya `-2` atau `5`) | `quantity` | **Wajib** |

| Field | Wajib | Aturan |
|-------|-------|--------|
| `item_id` | ya | Barang harus ada dan **aktif** |
| `type` | ya | `IN`, `OUT`, atau `ADJUST` |
| `quantity` | ya | Lihat tabel di atas; nilai absolut ≤ 1.000.000 |
| `trx_date` | tidak | Tanggal valid `YYYY-MM-DD`, **≤ hari ini (waktu lokal)**; default hari ini |
| `note` | sesuai `type` | ≤ 255 karakter |

## 3. Endpoint

### 3.1 Autentikasi

#### `POST /auth/login`
Request:
```json
{ "username": "admin", "password": "rahasia" }
```
- `200` → `{ "user": { "id": 1, "username": "admin" } }`, lalu set cookie `sid`.
- `401 INVALID_CREDENTIALS` dengan pesan umum. Server tidak memberi tahu apakah yang salah username atau password.
- `429 RATE_LIMITED`

#### `POST /auth/logout`
- `204`. Sesi dihapus dan cookie dikosongkan. Tetap `204` walaupun belum login.

#### `GET /auth/me`
- `200` → `{ "user": { "id": 1, "username": "admin" } }`
- `401 UNAUTHENTICATED`

### 3.2 Dashboard

#### `GET /dashboard`
```json
{
  "active_items": 18,
  "low_stock_items": 3,
  "recent_transactions": [ /* 10 Transaction, urut created_at DESC, id DESC */ ]
}
```

### 3.3 Barang

#### `GET /items`
Daftar stok (US-08, US-09).

| Query | Default | Keterangan |
|-------|---------|------------|
| `q` | – | Cari di `sku` atau `name` (substring, tidak membedakan huruf besar-kecil) |
| `category` | – | Cocok persis |
| `low_stock` | – | `true` → hanya barang dengan `is_low_stock = true` |
| `status` | `active` | `active`, `inactive`, atau `all` |
| `sort` | `sku` | `sku`, `name`, `category`, `rack_location`, `stock`. Awali dengan `-` untuk urutan menurun, misalnya `-stock`. |

- `200` → `{ "data": [Item, ...] }`

#### `GET /items/suggestions`
Saran isian kategori dan lokasi rak (PRD §5.2), diambil dari nilai unik yang sudah ada.

- `200` → `{ "categories": ["ATK", "Kertas"], "rack_locations": ["R1-A", "R2-B"] }`

#### `GET /items/:id`
- `200` → `Item`
- `404 NOT_FOUND`

#### `POST /items`
Tambah barang (US-02). Stok awal selalu 0. Untuk mengisi stok awal, catat transaksi `ADJUST` dengan note "Stok awal".

Request:
```json
{ "sku": "BRG-01", "name": "Pulpen Hitam", "category": "ATK", "rack_location": "R1-A", "min_stock": 3 }
```
- `201` → `Item`, dengan header `Location: /api/items/1`
- `409 SKU_ALREADY_EXISTS`, `422 VALIDATION_ERROR`

#### `PATCH /items/:id`
Ubah data barang (US-03), termasuk menonaktifkan atau mengaktifkan kembali (US-04) lewat `is_active`. Hanya field yang dikirim yang diubah.

Request (contoh: pindah rak dan menonaktifkan barang):
```json
{ "rack_location": "R3-C", "is_active": false }
```
- `200` → `Item`
- `404 NOT_FOUND`, `409 SKU_ALREADY_EXISTS`, `422 VALIDATION_ERROR`
- Barang yang dinonaktifkan boleh masih memiliki stok. Stoknya tetap terlihat di `GET /items?status=inactive`.

#### `DELETE /items/:id`
- `405 METHOD_NOT_ALLOWED`. Barang tidak bisa dihapus. Gunakan `PATCH` dengan `is_active: false`.

### 3.4 Transaksi

#### `GET /transactions`
Riwayat transaksi (US-10), untuk semua barang atau per barang.

| Query | Default | Keterangan |
|-------|---------|------------|
| `item_id` | – | Filter per barang |
| `type` | – | `IN`, `OUT`, `ADJUST`; boleh lebih dari satu, dipisah koma (misalnya `IN,ADJUST`) |
| `from`, `to` | – | Rentang `trx_date`, inklusif (`YYYY-MM-DD`) |
| `sort` | `-trx_date` | `trx_date` atau `-trx_date` (`id` selalu dipakai sebagai pengurut kedua), atau `-created_at` |
| `page`, `page_size` | `1`, `50` | Lihat §1.2 |

- `200` → `{ "data": [Transaction, ...], "meta": { ... } }`
- `422 VALIDATION_ERROR` jika `from > to` atau formatnya salah.

#### `GET /transactions/:id`
- `200` → `Transaction`
- `404 NOT_FOUND`

#### `POST /transactions`
Catat barang masuk, keluar, atau penyesuaian (US-05, US-06, US-07).

Request:
```json
{ "item_id": 1, "type": "OUT", "quantity": 3, "trx_date": "2026-12-16", "note": "Terjual" }
```
- `201` → `{ "transaction": Transaction, "item": Item }`. `item` berisi stok terbaru supaya UI tidak perlu mengambil data ulang. Header: `Location: /api/transactions/17`.
- `404 NOT_FOUND` jika `item_id` tidak ada.
- `422 ITEM_INACTIVE`
- `422 VALIDATION_ERROR` (termasuk `trx_date` di masa depan, atau `note` kosong untuk `ADJUST`)
- `422 INSUFFICIENT_STOCK`. Server menunjukkan tanggal pertama di mana saldo akan menjadi minus:

```json
{
  "error": {
    "code": "INSUFFICIENT_STOCK",
    "message": "Stok BRG-01 tidak cukup pada 2026-12-05: tersedia 0, diminta 3.",
    "details": {
      "item_id": 1,
      "requested": 3,
      "shortfall_date": "2026-12-05",
      "available_on_date": 0
    }
  }
}
```

**Alur di server:**
1. Validasi input.
2. Mulai `BEGIN IMMEDIATE`.
3. Cek barang ada dan aktif.
4. Cek saldo berjalan dan isi `details` jika gagal.
5. `INSERT`.
6. `COMMIT`.

Trigger `trg_trx_no_negative_stock` di database tetap menjadi pengaman terakhir. Jika trigger yang menolak, server tetap membalas `422 INSUFFICIENT_STOCK`.

#### `PUT` / `PATCH` / `DELETE /transactions/:id`
- `405 METHOD_NOT_ALLOWED` dengan pesan "Transaksi tidak bisa diubah atau dihapus; catat transaksi ADJUST untuk koreksi."

### 3.5 Ekspor CSV (US-11)

| Endpoint | Isi | Filter |
|----------|-----|--------|
| `GET /items/export.csv` | Daftar stok | Query sama dengan `GET /items` |
| `GET /transactions/export.csv` | Riwayat transaksi | Query sama dengan `GET /transactions`, **tanpa pagination** (semua baris yang cocok) |

- Respons: `200`, `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="stok-2026-12-17.csv"` (untuk transaksi: `transaksi-2026-12-17.csv`).
- Encoding: UTF-8 **dengan BOM**, supaya Excel membaca karakter dengan benar.
- Pemisah kolom: default `;`, karena Excel dengan pengaturan regional Indonesia memakai `;`. Bisa diganti `,` dengan query `delimiter=comma`.
- Baris pertama berisi nama kolom. Akhir baris memakai CRLF (`\r\n`), sesuai RFC 4180 dan Excel.
- Nilai yang mengandung pemisah, tanda kutip, atau baris baru diapit tanda kutip ganda (tanda kutip di dalamnya digandakan). Nilai teks yang diawali `=`, `+`, `-`, `@`, tab, atau carriage return diberi awalan `'` untuk mencegah formula injection di Excel. Pengecualian: kolom angka, misalnya `qty_delta` bernilai `-3`.
- `null` ditulis sebagai sel kosong. Boolean (`is_low_stock`, `is_active`) ditulis `ya` / `tidak`.
- Query `delimiter` selain `semicolon` atau `comma` dibalas `422 VALIDATION_ERROR`. Query `page` dan `page_size` diabaikan pada ekspor transaksi.
- Wajib login, sama seperti endpoint lain. Dari browser cukup tautan biasa ke `/api/...export.csv`; cookie sesi ikut terkirim.
- Kolom:
  - **Stok:** `sku; name; category; rack_location; stock; min_stock; is_low_stock; is_active`
  - **Transaksi:** `trx_date; sku; name; type; quantity; qty_delta; note; created_at`

## 4. Pemetaan user story

| User story | Endpoint |
|------------|----------|
| US-01 Login/logout | `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| US-02 Tambah barang | `POST /items`, `GET /items/suggestions` |
| US-03 Ubah barang | `PATCH /items/:id` |
| US-04 Nonaktifkan barang | `PATCH /items/:id` (`is_active: false`) |
| US-05 Barang masuk | `POST /transactions` (`type: IN`) |
| US-06 Barang keluar | `POST /transactions` (`type: OUT`) |
| US-07 Penyesuaian | `POST /transactions` (`type: ADJUST`) |
| US-08 Daftar stok | `GET /items` |
| US-09 Stok menipis | `GET /items?low_stock=true`, `GET /dashboard` |
| US-10 Riwayat | `GET /transactions`, `GET /transactions/:id` |
| US-11 Ekspor CSV | `GET /items/export.csv`, `GET /transactions/export.csv` |
| PRD §5.5 Dashboard | `GET /dashboard` |
