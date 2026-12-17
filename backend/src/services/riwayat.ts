import type { DB } from '../db/index.js';
import { getTransactionDto, TRANSACTION_SELECT, toTransactionDto, type TransactionDto, type TransactionType } from './mappers.js';

export type TransactionSort = 'trx_date' | '-trx_date' | '-created_at';

/** Query yang sudah divalidasi route (docs/api-contract.md §3.4). */
export interface DaftarTransaksiQuery {
  item_id?: number;
  type?: TransactionType[];
  /** Rentang trx_date inklusif, YYYY-MM-DD. */
  from?: string;
  to?: string;
  /** Default `-trx_date`. */
  sort?: TransactionSort;
  /** Default 1. */
  page?: number;
  /** Default 50 (maksimum 200 dijaga route). */
  page_size?: number;
}

export interface Paginated<T> {
  data: T[];
  meta: { page: number; page_size: number; total: number };
}

/** Urutan tampilan (docs/erd.md): id selalu pengurut kedua agar stabil saat tanggalnya sama. */
const ORDER_BY: Record<TransactionSort, string> = {
  trx_date: 't.trx_date ASC, t.id ASC',
  '-trx_date': 't.trx_date DESC, t.id DESC',
  '-created_at': 't.created_at DESC, t.id DESC',
};

/** WHERE + parameter dari filter; dipakai daftar (dipaginasi) dan ekspor CSV (semua baris). */
function buildFilter(query: DaftarTransaksiQuery): { whereSql: string; params: Record<string, unknown> } {
  const where: string[] = [];
  const params: Record<string, unknown> = {};

  if (query.item_id !== undefined) {
    where.push('t.item_id = @item_id');
    params.item_id = query.item_id;
  }
  if (query.type?.length) {
    // Nama parameter dibuat dari indeks, nilainya tetap terikat (bukan disisipkan ke SQL).
    where.push(`t.type IN (${query.type.map((_, i) => `@type${i}`).join(', ')})`);
    query.type.forEach((t, i) => (params[`type${i}`] = t));
  }
  if (query.from) {
    where.push('t.trx_date >= @from');
    params.from = query.from;
  }
  if (query.to) {
    where.push('t.trx_date <= @to');
    params.to = query.to;
  }

  return { whereSql: where.length ? ` WHERE ${where.join(' AND ')}` : '', params };
}

/** GET /transactions — US-10. Riwayat semua barang atau per barang, dipaginasi. */
export function daftarTransaksi(db: DB, query: DaftarTransaksiQuery = {}): Paginated<TransactionDto> {
  const { whereSql, params } = buildFilter(query);
  const page = query.page ?? 1;
  const pageSize = query.page_size ?? 50;

  const { total } = db.prepare(`SELECT COUNT(*) AS total FROM stock_transactions t${whereSql}`).get(params) as { total: number };
  const rows = db
    .prepare(`${TRANSACTION_SELECT}${whereSql} ORDER BY ${ORDER_BY[query.sort ?? '-trx_date']} LIMIT @limit OFFSET @offset`)
    .all({ ...params, limit: pageSize, offset: (page - 1) * pageSize });

  return { data: rows.map(toTransactionDto), meta: { page, page_size: pageSize, total } };
}

/** GET /transactions/export.csv — filter dan urutan sama, tanpa pagination (kontrak §3.5). */
export function semuaTransaksi(db: DB, query: Omit<DaftarTransaksiQuery, 'page' | 'page_size'> = {}): TransactionDto[] {
  const { whereSql, params } = buildFilter(query);
  return db
    .prepare(`${TRANSACTION_SELECT}${whereSql} ORDER BY ${ORDER_BY[query.sort ?? '-trx_date']}`)
    .all(params)
    .map(toTransactionDto);
}

export const ambilTransaksi = getTransactionDto;

export interface Dashboard {
  active_items: number;
  low_stock_items: number;
  recent_transactions: TransactionDto[];
}

/** GET /dashboard — PRD §5.5: barang aktif, barang aktif menipis, 10 transaksi terakhir dicatat. */
export function ringkasanDashboard(db: DB): Dashboard {
  const counts = db
    .prepare(
      `SELECT COALESCE(SUM(is_active = 1), 0) AS active_items,
              COALESCE(SUM(is_low_stock = 1), 0) AS low_stock_items
       FROM v_item_stock`,
    )
    .get() as { active_items: number; low_stock_items: number };
  return { ...counts, recent_transactions: daftarTransaksi(db, { sort: '-created_at', page_size: 10 }).data };
}
