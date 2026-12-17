import type { DB } from '../db/index.js';
import { AppError } from '../lib/errors.js';

/** Bentuk JSON `Item` dan `Transaction` sesuai docs/api-contract.md §2. */
export type TransactionType = 'IN' | 'OUT' | 'ADJUST';

export interface ItemDto {
  id: number;
  sku: string;
  name: string;
  category: string | null;
  rack_location: string | null;
  min_stock: number;
  is_active: boolean;
  stock: number;
  is_low_stock: boolean;
  created_at: string;
  updated_at: string;
}

export interface TransactionDto {
  id: number;
  item: { id: number; sku: string; name: string };
  type: TransactionType;
  quantity: number;
  qty_delta: number;
  trx_date: string;
  note: string | null;
  created_at: string;
}

interface ItemStockRow {
  id: number;
  sku: string;
  name: string;
  category: string | null;
  rack_location: string | null;
  min_stock: number;
  is_active: number;
  stock: number;
  is_low_stock: number;
  created_at: string;
  updated_at: string;
}

interface TransactionRow {
  id: number;
  item_id: number;
  sku: string;
  name: string;
  type: TransactionType;
  qty_delta: number;
  trx_date: string;
  note: string | null;
  created_at: string;
}

/** SELECT barang + stok terhitung (v_item_stock) + timestamp; alias `v` dan `i`. */
export const ITEM_SELECT = `SELECT v.id, v.sku, v.name, v.category, v.rack_location, v.min_stock, v.is_active,
       v.stock, v.is_low_stock, i.created_at, i.updated_at
FROM v_item_stock v JOIN items i ON i.id = v.id`;

export function toItemDto(row: unknown): ItemDto {
  const r = row as ItemStockRow;
  return { ...r, is_active: r.is_active === 1, is_low_stock: r.is_low_stock === 1 };
}

/** Barang beserta stok terhitung dari v_item_stock. */
export function getItemDto(db: DB, id: number): ItemDto {
  const row = db.prepare(`${ITEM_SELECT} WHERE v.id = ?`).get(id);
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Barang tidak ditemukan.');
  return toItemDto(row);
}

/** SELECT transaksi + ringkasan barang; alias `t` dan `i`. */
export const TRANSACTION_SELECT = `SELECT t.id, t.item_id, i.sku, i.name, t.type, t.qty_delta, t.trx_date, t.note, t.created_at
FROM stock_transactions t JOIN items i ON i.id = t.item_id`;

export function getTransactionDto(db: DB, id: number): TransactionDto {
  const row = db.prepare(`${TRANSACTION_SELECT} WHERE t.id = ?`).get(id);
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Transaksi tidak ditemukan.');
  return toTransactionDto(row);
}

export function toTransactionDto(raw: unknown): TransactionDto {
  const row = raw as TransactionRow;
  return {
    id: row.id,
    item: { id: row.item_id, sku: row.sku, name: row.name },
    type: row.type,
    quantity: Math.abs(row.qty_delta),
    qty_delta: row.qty_delta,
    trx_date: row.trx_date,
    note: row.note,
    created_at: row.created_at,
  };
}
