import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { DB } from '../db/index.js';
import { delimiterQuerySchema, sendCsv, toCsv, type CsvColumn } from '../lib/csv.js';
import { todayIn } from '../lib/dates.js';
import { AppError } from '../lib/errors.js';
import type { ItemDto } from '../services/mappers.js';
import { ambilBarang, buatBarang, daftarBarang, ITEM_SORT_FIELDS, saranBarang, ubahBarang } from '../services/barang.js';

// ---------- Skema (docs/api-contract.md §2.1, §3.3) ----------

const requiredText = (label: string, max: number) =>
  z
    .string({ error: `${label} wajib diisi.` })
    .trim()
    .min(1, { error: `${label} wajib diisi.` })
    .max(max, { error: `${label} maksimal ${max} karakter.` });

/** Teks opsional: di-trim; kosong → null (kontrak §1). */
const optionalText = (label: string, max: number) =>
  z
    .string({ error: `${label} harus berupa teks.` })
    .trim()
    .max(max, { error: `${label} maksimal ${max} karakter.` })
    .nullable()
    .transform((v) => (v === '' ? null : v));

const itemFields = {
  sku: requiredText('SKU', 32),
  name: requiredText('Nama barang', 100),
  category: optionalText('Kategori', 50).optional(),
  rack_location: optionalText('Lokasi rak', 50).optional(),
  min_stock: z
    .number({ error: 'Stok minimum harus berupa angka.' })
    .int({ error: 'Stok minimum harus bilangan bulat 0–1.000.000.' })
    .min(0, { error: 'Stok minimum harus bilangan bulat 0–1.000.000.' })
    .max(1_000_000, { error: 'Stok minimum harus bilangan bulat 0–1.000.000.' })
    .optional(),
  is_active: z.boolean({ error: 'Status aktif harus true atau false.' }).optional(),
};

/** `stock`, `is_low_stock`, `id`, dll. di body tidak ada di skema → dibuang (read-only). */
const createItemSchema = z.object(itemFields);
const updateItemSchema = z.object({
  ...itemFields,
  sku: itemFields.sku.optional(),
  name: itemFields.name.optional(),
});

const SORTS = ITEM_SORT_FIELDS.flatMap((f) => [f, `-${f}`] as const);

const listQuerySchema = z.object({
  q: z.string().trim().optional(),
  category: z.string().trim().optional(),
  low_stock: z.enum(['true', 'false'], { error: 'low_stock harus true atau false.' }).optional(),
  status: z.enum(['active', 'inactive', 'all'], { error: 'Status harus active, inactive, atau all.' }).optional(),
  sort: z.enum(SORTS, { error: `Urutan harus salah satu dari: ${SORTS.join(', ')}.` }).optional(),
});

const idParam = z.coerce.number({ error: 'ID barang tidak valid.' }).int().positive({ error: 'ID barang tidak valid.' });

/** Kolom ekspor stok (kontrak §3.5). */
const ITEM_CSV_COLUMNS: CsvColumn<ItemDto>[] = [
  { header: 'sku', value: (i) => i.sku },
  { header: 'name', value: (i) => i.name },
  { header: 'category', value: (i) => i.category },
  { header: 'rack_location', value: (i) => i.rack_location },
  { header: 'stock', value: (i) => i.stock, numeric: true },
  { header: 'min_stock', value: (i) => i.min_stock, numeric: true },
  { header: 'is_low_stock', value: (i) => i.is_low_stock },
  { header: 'is_active', value: (i) => i.is_active },
];

function parseId(raw: string): number {
  const result = idParam.safeParse(raw);
  if (!result.success) throw new AppError(404, 'NOT_FOUND', 'Barang tidak ditemukan.');
  return result.data;
}

const methodNotAllowed: RequestHandler = (_req, _res, next) => {
  next(new AppError(405, 'METHOD_NOT_ALLOWED', 'Barang tidak bisa dihapus; nonaktifkan dengan PATCH is_active: false.'));
};

// ---------- Router ----------

/** /api/items — dipasang di belakang middleware `authenticate`. */
export function createItemsRouter(db: DB): Router {
  const router = Router();

  router.get('/', (req, res) => {
    const { low_stock, ...query } = listQuerySchema.parse(req.query);
    res.json({ data: daftarBarang(db, { ...query, low_stock: low_stock === 'true' }) });
  });

  // Harus sebelum /:id.
  router.get('/suggestions', (_req, res) => {
    res.json(saranBarang(db));
  });

  // US-11. Harus sebelum /:id. Filter sama dengan GET /items.
  router.get('/export.csv', (req, res) => {
    const { delimiter: _delimiter, ...filters } = req.query;
    const { low_stock, ...query } = listQuerySchema.parse(filters);
    const { delimiter } = delimiterQuerySchema.parse(req.query);
    const items = daftarBarang(db, { ...query, low_stock: low_stock === 'true' });
    sendCsv(res, `stok-${todayIn()}.csv`, toCsv(ITEM_CSV_COLUMNS, items, delimiter));
  });

  router.post('/', (req, res) => {
    const item = buatBarang(db, createItemSchema.parse(req.body));
    res.status(201).location(`/api/items/${item.id}`).json(item);
  });

  router.get('/:id', (req, res) => {
    res.json(ambilBarang(db, parseId(req.params.id)));
  });

  router.patch('/:id', (req, res) => {
    const id = parseId(req.params.id);
    res.json(ubahBarang(db, id, updateItemSchema.parse(req.body)));
  });

  router.delete('/:id', methodNotAllowed);

  return router;
}
