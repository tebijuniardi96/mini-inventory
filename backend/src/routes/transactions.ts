import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { DB } from '../db/index.js';
import { currentUser } from '../lib/auth.js';
import { delimiterQuerySchema, sendCsv, toCsv, type CsvColumn } from '../lib/csv.js';
import { isValidDate, todayIn } from '../lib/dates.js';
import { AppError } from '../lib/errors.js';
import type { TransactionDto } from '../services/mappers.js';
import { ambilTransaksi, daftarTransaksi, semuaTransaksi } from '../services/riwayat.js';
import { buatTransaksi } from '../services/transaksi.js';

/**
 * Body POST /transactions (docs/api-contract.md §2.2). Zod hanya memeriksa bentuk dan tipe;
 * aturan yang bergantung pada type/tanggal/stok ada di services/transaksi.ts.
 * Angka berupa string ("3") ditolak, sesuai kontrak §1.
 */
const createTransactionSchema = z.object({
  item_id: z
    .number({ error: 'Barang wajib dipilih.' })
    .int({ error: 'ID barang harus bilangan bulat.' })
    .positive({ error: 'ID barang tidak valid.' }),
  type: z.enum(['IN', 'OUT', 'ADJUST'], { error: 'Jenis transaksi harus IN, OUT, atau ADJUST.' }),
  quantity: z.number({ error: 'Jumlah wajib diisi dengan angka.' }),
  trx_date: z.string({ error: 'Tanggal harus berupa teks YYYY-MM-DD.' }).optional(),
  note: z.string({ error: 'Keterangan harus berupa teks.' }).nullable().optional(),
});

const TYPES = ['IN', 'OUT', 'ADJUST'] as const;

const dateParam = (label: string) =>
  z
    .string()
    .refine(isValidDate, { error: `Tanggal ${label} harus berformat YYYY-MM-DD dan valid.` })
    .optional();

const intParam = (label: string, min: number, max: number) =>
  z.coerce
    .number({ error: `${label} harus berupa angka.` })
    .int({ error: `${label} harus bilangan bulat.` })
    .min(min, { error: `${label} minimal ${min}.` })
    .max(max, { error: `${label} maksimal ${max}.` })
    .optional();

/** Query GET /transactions (kontrak §3.4). */
const listQuerySchema = z
  .object({
    item_id: intParam('ID barang', 1, Number.MAX_SAFE_INTEGER),
    // "IN,ADJUST" → ['IN', 'ADJUST']
    // Divalidasi sebagai satu field agar error dilaporkan di "type", bukan "type.0".
    type: z
      .string()
      .transform((s) => s.split(',').map((t) => t.trim().toUpperCase()).filter(Boolean))
      .refine((list) => list.length > 0 && list.every((t) => (TYPES as readonly string[]).includes(t)), {
        error: 'Jenis transaksi harus IN, OUT, atau ADJUST (boleh lebih dari satu, dipisah koma).',
      })
      .transform((list) => list as (typeof TYPES)[number][])
      .optional(),
    from: dateParam('awal'),
    to: dateParam('akhir'),
    sort: z.enum(['trx_date', '-trx_date', '-created_at'], { error: 'Urutan harus trx_date, -trx_date, atau -created_at.' }).optional(),
    page: intParam('Halaman', 1, Number.MAX_SAFE_INTEGER),
    page_size: intParam('Jumlah per halaman', 1, 200),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    path: ['from'],
    error: 'Tanggal awal tidak boleh setelah tanggal akhir.',
  });

/** Kolom ekspor transaksi (kontrak §3.5). */
const TRANSACTION_CSV_COLUMNS: CsvColumn<TransactionDto>[] = [
  { header: 'trx_date', value: (t) => t.trx_date },
  { header: 'sku', value: (t) => t.item.sku },
  { header: 'name', value: (t) => t.item.name },
  { header: 'type', value: (t) => t.type },
  { header: 'quantity', value: (t) => t.quantity, numeric: true },
  { header: 'qty_delta', value: (t) => t.qty_delta, numeric: true },
  { header: 'note', value: (t) => t.note },
  { header: 'created_at', value: (t) => t.created_at },
];

function parseId(raw: string): number {
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id < 1) throw new AppError(404, 'NOT_FOUND', 'Transaksi tidak ditemukan.');
  return id;
}

const methodNotAllowed: RequestHandler = (_req, _res, next) => {
  next(
    new AppError(405, 'METHOD_NOT_ALLOWED', 'Transaksi tidak bisa diubah atau dihapus; catat transaksi ADJUST untuk koreksi.'),
  );
};

/** /api/transactions — dipasang di belakang middleware `authenticate`. */
export function createTransactionsRouter(db: DB): Router {
  const router = Router();

  // US-05, US-06, US-07
  router.post('/', (req, res) => {
    const body = createTransactionSchema.parse(req.body);
    // user_id selalu dari sesi; nilai user_id di body (jika ada) diabaikan.
    const result = buatTransaksi(db, { ...body, user_id: currentUser(res).id });
    res.status(201).location(`/api/transactions/${result.transaction.id}`).json(result);
  });

  // US-10
  router.get('/', (req, res) => {
    res.json(daftarTransaksi(db, listQuerySchema.parse(req.query)));
  });

  // US-11. Harus sebelum /:id. page/page_size diabaikan (semua baris yang cocok).
  router.get('/export.csv', (req, res) => {
    const { page: _page, page_size: _pageSize, delimiter: _delimiter, ...filters } = req.query;
    const query = listQuerySchema.parse(filters);
    const { delimiter } = delimiterQuerySchema.parse(req.query);
    sendCsv(res, `transaksi-${todayIn()}.csv`, toCsv(TRANSACTION_CSV_COLUMNS, semuaTransaksi(db, query), delimiter));
  });

  // Transaksi append-only (docs/erd.md): hanya bisa dibaca.
  router
    .route('/:id')
    .get((req, res) => {
      res.json(ambilTransaksi(db, parseId(req.params.id)));
    })
    .put(methodNotAllowed)
    .patch(methodNotAllowed)
    .delete(methodNotAllowed);

  return router;
}
