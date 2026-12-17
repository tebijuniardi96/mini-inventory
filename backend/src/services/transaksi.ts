import type { DB } from '../db/index.js';
import { isValidDate, todayIn } from '../lib/dates.js';
import { AppError } from '../lib/errors.js';
import { getItemDto, getTransactionDto, type ItemDto, type TransactionDto, type TransactionType } from './mappers.js';

/** Body `POST /transactions` (docs/api-contract.md §2.2) + pencatat dari sesi login. */
export interface BuatTransaksiInput {
  item_id: number;
  type: TransactionType;
  /** IN/OUT: > 0. ADJUST: bertanda, ≠ 0. */
  quantity: number;
  /** Default hari ini (waktu lokal toko). */
  trx_date?: string;
  note?: string | null;
  /** Diisi route dari sesi, bukan dari body. */
  user_id: number;
}

export interface BuatTransaksiOptions {
  /** Tanggal hari ini `YYYY-MM-DD`; default menurut env TZ. Untuk test. */
  today?: string;
}

export interface BuatTransaksiResult {
  transaction: TransactionDto;
  /** Barang dengan stok terbaru. */
  item: ItemDto;
}

const MAX_QTY = 1_000_000;

function validationError(field: string, message: string): never {
  throw new AppError(422, 'VALIDATION_ERROR', 'Data tidak valid.', [{ field, message }]);
}

/** Aturan bentuk input yang bergantung pada `type` dan tanggal lokal; mengembalikan qty_delta. */
function normalize(input: BuatTransaksiInput, today: string) {
  const { type, quantity } = input;
  if (!['IN', 'OUT', 'ADJUST'].includes(type)) validationError('type', 'Jenis transaksi tidak dikenal.');
  if (!Number.isInteger(quantity)) validationError('quantity', 'Jumlah harus bilangan bulat.');
  if (Math.abs(quantity) > MAX_QTY) validationError('quantity', 'Jumlah maksimal 1.000.000.');
  if (type === 'ADJUST' && quantity === 0) validationError('quantity', 'Jumlah penyesuaian tidak boleh 0.');
  if (type !== 'ADJUST' && quantity <= 0) validationError('quantity', 'Jumlah harus lebih dari 0.');

  const trxDate = input.trx_date ?? today;
  if (!isValidDate(trxDate)) validationError('trx_date', 'Format tanggal harus YYYY-MM-DD.');
  if (trxDate > today) validationError('trx_date', 'Tanggal transaksi tidak boleh di masa depan.');

  const note = input.note?.trim() || null;
  if (note && note.length > 255) validationError('note', 'Keterangan maksimal 255 karakter.');
  if (type === 'ADJUST' && !note) validationError('note', 'Alasan penyesuaian wajib diisi.');

  return { qtyDelta: type === 'OUT' ? -quantity : quantity, trxDate, note };
}

/**
 * Mencatat transaksi stok (barang masuk, keluar, atau penyesuaian) secara atomik.
 *
 * Semua langkah berjalan dalam satu `BEGIN IMMEDIATE … COMMIT`:
 *   1. kunci tulis database diambil di awal — padanan `SELECT … FOR UPDATE` di SQLite,
 *      sehingga tidak ada transaksi lain yang bisa menyelip di antara cek stok dan INSERT;
 *   2. barang harus ada dan aktif;
 *   3. untuk pengurangan stok, saldo berjalan dicek di tanggal transaksi dan setiap tanggal sesudahnya;
 *   4. INSERT ke stock_transactions (stok tidak disimpan; selalu SUM(qty_delta)).
 * Jika satu langkah gagal, better-sqlite3 otomatis menjalankan ROLLBACK — tidak ada data setengah jadi.
 *
 * @throws AppError 404 NOT_FOUND, 422 VALIDATION_ERROR / ITEM_INACTIVE / INSUFFICIENT_STOCK
 */
export function buatTransaksi(db: DB, input: BuatTransaksiInput, options: BuatTransaksiOptions = {}): BuatTransaksiResult {
  const { qtyDelta, trxDate, note } = normalize(input, options.today ?? todayIn());

  const run = db.transaction((): number => {
    const item = db.prepare(`SELECT id, sku, is_active FROM items WHERE id = ?`).get(input.item_id) as
      | { id: number; sku: string; is_active: number }
      | undefined;
    if (!item) throw new AppError(404, 'NOT_FOUND', 'Barang tidak ditemukan.');
    if (item.is_active !== 1) {
      throw new AppError(422, 'ITEM_INACTIVE', `Barang ${item.sku} nonaktif dan tidak bisa dicatat transaksinya.`);
    }

    if (qtyDelta < 0) {
      const shortfall = db
        .prepare(
          `WITH dates(d) AS (
             SELECT @trx_date
             UNION
             SELECT trx_date FROM stock_transactions WHERE item_id = @item_id AND trx_date > @trx_date
           )
           SELECT d, (SELECT COALESCE(SUM(qty_delta), 0) FROM stock_transactions
                      WHERE item_id = @item_id AND trx_date <= d) AS available
           FROM dates
           WHERE available + @qty_delta < 0
           ORDER BY d
           LIMIT 1`,
        )
        .get({ item_id: item.id, trx_date: trxDate, qty_delta: qtyDelta }) as { d: string; available: number } | undefined;

      if (shortfall) {
        const requested = -qtyDelta;
        throw new AppError(
          422,
          'INSUFFICIENT_STOCK',
          `Stok ${item.sku} tidak cukup pada ${shortfall.d}: tersedia ${shortfall.available}, diminta ${requested}.`,
          { item_id: item.id, requested, shortfall_date: shortfall.d, available_on_date: shortfall.available },
        );
      }
    }

    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO stock_transactions (item_id, user_id, type, qty_delta, trx_date, note)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(item.id, input.user_id, input.type, qtyDelta, trxDate, note);
    return Number(lastInsertRowid);
  });

  let id: number;
  try {
    id = run.immediate();
  } catch (err) {
    // Pengaman terakhir di database (trigger); balasan tetap sesuai kontrak.
    if (err instanceof Error && err.message === 'Stok tidak boleh minus') {
      throw new AppError(422, 'INSUFFICIENT_STOCK', 'Stok tidak cukup untuk transaksi ini.');
    }
    throw err;
  }

  return { transaction: getTransactionDto(db, id), item: getItemDto(db, input.item_id) };
}
