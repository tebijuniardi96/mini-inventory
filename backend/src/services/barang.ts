import type { DB } from '../db/index.js';
import { AppError } from '../lib/errors.js';
import { getItemDto, ITEM_SELECT, toItemDto, type ItemDto } from './mappers.js';

/** Kolom yang boleh dipakai untuk mengurutkan daftar barang (kontrak §3.3). */
export const ITEM_SORT_FIELDS = ['sku', 'name', 'category', 'rack_location', 'stock'] as const;
export type ItemSortField = (typeof ITEM_SORT_FIELDS)[number];
export type ItemSort = ItemSortField | `-${ItemSortField}`;

export interface DaftarBarangQuery {
  q?: string;
  category?: string;
  low_stock?: boolean;
  /** Default `active`. */
  status?: 'active' | 'inactive' | 'all';
  /** Default `sku`. */
  sort?: ItemSort;
}

/** Input yang sudah divalidasi dan di-trim oleh route (Zod). */
export interface BarangInput {
  sku: string;
  name: string;
  category?: string | null;
  rack_location?: string | null;
  min_stock?: number;
  is_active?: boolean;
}

const SORT_SQL: Record<ItemSortField, string> = {
  sku: 'v.sku COLLATE NOCASE',
  name: 'v.name COLLATE NOCASE',
  category: 'v.category COLLATE NOCASE',
  rack_location: 'v.rack_location COLLATE NOCASE',
  stock: 'v.stock',
};

/** Escape % dan _ agar pencarian `q` diperlakukan sebagai teks biasa. */
const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** GET /items — US-08, US-09. Daftar barang selalu utuh (tanpa pagination, kontrak §1.2). */
export function daftarBarang(db: DB, query: DaftarBarangQuery = {}): ItemDto[] {
  const where: string[] = [];
  const params: Record<string, unknown> = {};

  const status = query.status ?? 'active';
  if (status !== 'all') {
    where.push('v.is_active = @active');
    params.active = status === 'active' ? 1 : 0;
  }
  if (query.category) {
    where.push('v.category = @category');
    params.category = query.category;
  }
  if (query.low_stock) where.push('v.is_low_stock = 1');
  if (query.q) {
    where.push(`(v.sku LIKE @q ESCAPE '\\' OR v.name LIKE @q ESCAPE '\\')`);
    params.q = likePattern(query.q);
  }

  const sort = query.sort ?? 'sku';
  const desc = sort.startsWith('-');
  const field = (desc ? sort.slice(1) : sort) as ItemSortField;
  const order = `${SORT_SQL[field]} ${desc ? 'DESC' : 'ASC'} NULLS LAST, v.id ASC`;

  const sql = `${ITEM_SELECT}${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY ${order}`;
  return db.prepare(sql).all(params).map(toItemDto);
}

/** GET /items/suggestions — saran isian kategori dan lokasi rak dari nilai yang sudah ada (PRD §5.2). */
export function saranBarang(db: DB): { categories: string[]; rack_locations: string[] } {
  const distinct = (column: 'category' | 'rack_location') =>
    (db.prepare(`SELECT DISTINCT ${column} AS v FROM items WHERE ${column} IS NOT NULL ORDER BY ${column} COLLATE NOCASE`).all() as {
      v: string;
    }[]).map((r) => r.v);
  return { categories: distinct('category'), rack_locations: distinct('rack_location') };
}

export const ambilBarang = getItemDto;

function assertSkuFree(db: DB, sku: string, exceptId?: number): void {
  const taken = db.prepare(`SELECT id FROM items WHERE sku = ? AND id IS NOT ?`).get(sku, exceptId ?? null);
  if (taken) throw new AppError(409, 'SKU_ALREADY_EXISTS', `SKU ${sku} sudah dipakai barang lain.`);
}

/** Pengaman bila dua request menyelip di antara cek SKU dan INSERT/UPDATE. */
function rethrowUnique(err: unknown, sku: string | undefined): never {
  if (sku !== undefined && err instanceof Error && /UNIQUE constraint failed: items\.sku/.test(err.message)) {
    throw new AppError(409, 'SKU_ALREADY_EXISTS', `SKU ${sku} sudah dipakai barang lain.`);
  }
  throw err;
}

/** POST /items — US-02. Stok awal selalu 0; stok awal dicatat terpisah sebagai ADJUST. */
export function buatBarang(db: DB, input: BarangInput): ItemDto {
  assertSkuFree(db, input.sku);
  try {
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO items (sku, name, category, rack_location, min_stock, is_active)
         VALUES (@sku, @name, @category, @rack_location, @min_stock, @is_active)`,
      )
      .run({
        sku: input.sku,
        name: input.name,
        category: input.category ?? null,
        rack_location: input.rack_location ?? null,
        min_stock: input.min_stock ?? 0,
        is_active: input.is_active === false ? 0 : 1,
      });
    return getItemDto(db, Number(lastInsertRowid));
  } catch (err) {
    rethrowUnique(err, input.sku);
  }
}

/** PATCH /items/:id — US-03, US-04. Hanya field yang dikirim yang diubah; stok tidak bisa diubah di sini. */
export function ubahBarang(db: DB, id: number, input: Partial<BarangInput>): ItemDto {
  getItemDto(db, id); // 404 jika tidak ada

  const changes: Record<string, unknown> = {};
  for (const key of ['sku', 'name', 'category', 'rack_location', 'min_stock'] as const) {
    if (input[key] !== undefined) changes[key] = input[key];
  }
  if (input.is_active !== undefined) changes.is_active = input.is_active ? 1 : 0;
  if (Object.keys(changes).length === 0) return getItemDto(db, id);

  if (input.sku !== undefined) assertSkuFree(db, input.sku, id);
  try {
    const set = Object.keys(changes).map((k) => `${k} = @${k}`).join(', ');
    db.prepare(`UPDATE items SET ${set} WHERE id = @id`).run({ ...changes, id });
  } catch (err) {
    rethrowUnique(err, input.sku);
  }
  return getItemDto(db, id);
}
