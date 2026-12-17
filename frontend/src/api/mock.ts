/**
 * Mock in-memory dari docs/api-contract.md untuk mengembangkan UI tanpa backend.
 *
 * - Semua method async dan diberi jeda (default 300 ms) agar status loading terlihat.
 * - Aturan bisnis kontrak ikut ditiru, jadi error muncul secara alami:
 *   409 SKU_ALREADY_EXISTS, 422 VALIDATION_ERROR / INSUFFICIENT_STOCK / ITEM_INACTIVE,
 *   404 NOT_FOUND, 401 UNAUTHENTICATED / INVALID_CREDENTIALS.
 * - `failNext()` memaksa error pada panggilan berikutnya, untuk menguji tampilan error.
 *
 * Error dilempar sebagai `ApiError` yang sama dengan klien HTTP sungguhan.
 */
import { ApiError } from './client';
import type {
  AuthResponse,
  CreateItemInput,
  CreateTransactionInput,
  CreateTransactionResponse,
  Dashboard,
  DateString,
  ErrorCode,
  FieldError,
  InsufficientStockDetails,
  InventoryApi,
  Item,
  ItemListQuery,
  ItemSortField,
  ItemSuggestions,
  ListResponse,
  LoginInput,
  PaginatedResponse,
  Transaction,
  TransactionListQuery,
  TransactionType,
  UpdateItemInput,
  User,
} from './types';

// ---------- Konfigurasi ----------

/** Data mentah yang disimpan mock (setara baris tabel `items` dan `stock_transactions`). */
export interface MockItemRow {
  id: number;
  sku: string;
  name: string;
  category: string | null;
  rack_location: string | null;
  min_stock: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MockTransactionRow {
  id: number;
  item_id: number;
  type: TransactionType;
  qty_delta: number;
  trx_date: DateString;
  note: string | null;
  created_at: string;
}

export interface MockSeed {
  items: MockItemRow[];
  transactions: MockTransactionRow[];
}

export interface MockOptions {
  /** Jeda tiap panggilan dalam ms; angka tetap atau rentang [min, max]. Default 300. */
  delayMs?: number | [number, number];
  /** Data awal. Default `DEFAULT_SEED`. */
  seed?: MockSeed;
  /** Mulai dalam keadaan sudah login. Default true. */
  loggedIn?: boolean;
  /** Tanggal hari ini (waktu lokal toko). Default: tanggal sekarang di Asia/Jakarta. */
  today?: () => DateString;
  /** Waktu sekarang untuk created_at/updated_at. Default `new Date()`. */
  now?: () => Date;
}

/** Kredensial login mock (bukan rahasia; hanya untuk development). */
export const MOCK_CREDENTIALS: LoginInput = { username: 'admin', password: 'admin123' };

/** Error yang bisa dipaksa lewat `failNext()`. */
export type SimulatedError = 'SKU_ALREADY_EXISTS' | 'VALIDATION_ERROR' | 'INSUFFICIENT_STOCK' | 'ITEM_INACTIVE';

const SIMULATED: Record<SimulatedError, { status: number; message: string; details?: unknown }> = {
  SKU_ALREADY_EXISTS: { status: 409, message: 'SKU sudah dipakai barang lain.' },
  VALIDATION_ERROR: {
    status: 422,
    message: 'Data tidak valid.',
    details: [{ field: 'name', message: 'Nama barang wajib diisi.' }] satisfies FieldError[],
  },
  INSUFFICIENT_STOCK: {
    status: 422,
    message: 'Stok BRG-001 tidak cukup pada 2026-12-05: tersedia 8, diminta 9.',
    details: { item_id: 1, requested: 9, shortfall_date: '2026-12-05', available_on_date: 8 } satisfies InsufficientStockDetails,
  },
  ITEM_INACTIVE: { status: 422, message: 'Barang nonaktif tidak bisa dicatat transaksinya.' },
};

export interface MockApi extends InventoryApi {
  /**
   * Paksa panggilan berikutnya (method apa pun) gagal dengan error ini.
   * `override` bisa mengganti pesan/detail bawaan.
   */
  failNext(code: SimulatedError, override?: { message?: string; details?: unknown }): void;
  /** Kembalikan data ke seed awal dan status login awal. */
  reset(): void;
}

// ---------- Data contoh ----------

const T0 = '2026-12-01T01:00:00.000Z';

function seedItem(id: number, sku: string, name: string, category: string, rack: string, min: number, active = true): MockItemRow {
  return { id, sku, name, category, rack_location: rack, min_stock: min, is_active: active, created_at: T0, updated_at: T0 };
}

function seedTrx(id: number, item_id: number, type: TransactionType, qty_delta: number, trx_date: string, note: string | null): MockTransactionRow {
  return { id, item_id, type, qty_delta, trx_date, note, created_at: `${trx_date}T03:00:00.000Z` };
}

export const DEFAULT_SEED: MockSeed = {
  items: [
    seedItem(1, 'BRG-001', 'Pulpen Hitam', 'ATK', 'R1-A', 10),
    seedItem(2, 'BRG-002', 'Buku Tulis 38 Lembar', 'ATK', 'R1-B', 20),
    seedItem(3, 'BRG-003', 'Kertas HVS A4 70gr', 'Kertas', 'R2-A', 5),
    seedItem(4, 'BRG-004', 'Map Plastik', 'ATK', 'R1-C', 0),
    seedItem(5, 'BRG-005', 'Tinta Printer Hitam', 'Printer', 'R3-A', 2, false),
  ],
  transactions: [
    seedTrx(1, 1, 'ADJUST', 24, '2026-12-01', 'Stok awal'),
    seedTrx(2, 2, 'ADJUST', 40, '2026-12-01', 'Stok awal'),
    seedTrx(3, 3, 'ADJUST', 6, '2026-12-01', 'Stok awal'),
    seedTrx(4, 4, 'ADJUST', 15, '2026-12-01', 'Stok awal'),
    seedTrx(5, 5, 'ADJUST', 3, '2026-12-01', 'Stok awal'),
    seedTrx(6, 1, 'OUT', -16, '2026-12-05', 'Terjual'),
    seedTrx(7, 2, 'IN', 10, '2026-12-08', 'Kiriman supplier'),
    seedTrx(8, 3, 'OUT', -2, '2026-12-10', 'Terpakai'),
    seedTrx(9, 2, 'OUT', -12, '2026-12-12', 'Terjual'),
  ],
};

// ---------- Utilitas ----------

const LIMIT = 1_000_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function todayInJakarta(): DateString {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

function isValidDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function fail(status: number, code: ErrorCode, message: string, details?: unknown): never {
  throw new ApiError(status, code, message, details);
}

function failValidation(errors: FieldError[]): void {
  if (errors.length > 0) fail(422, 'VALIDATION_ERROR', 'Data tidak valid.', errors);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Trim; string kosong → null (untuk field opsional). Nilai bukan string dikembalikan apa adanya agar bisa ditolak validasi. */
function optionalText(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const t = value.trim();
  return t === '' ? null : t;
}

function isInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

// ---------- Validasi input (§2.1, §2.2) ----------

function validateItem(input: UpdateItemInput, partial: boolean): { clean: UpdateItemInput; errors: FieldError[] } {
  const errors: FieldError[] = [];
  const clean: UpdateItemInput = {};

  if (input.sku !== undefined || !partial) {
    const sku = typeof input.sku === 'string' ? input.sku.trim() : '';
    if (!sku) errors.push({ field: 'sku', message: 'SKU wajib diisi.' });
    else if (sku.length > 32) errors.push({ field: 'sku', message: 'SKU maksimal 32 karakter.' });
    else clean.sku = sku;
  }
  if (input.name !== undefined || !partial) {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name) errors.push({ field: 'name', message: 'Nama barang wajib diisi.' });
    else if (name.length > 100) errors.push({ field: 'name', message: 'Nama barang maksimal 100 karakter.' });
    else clean.name = name;
  }
  for (const field of ['category', 'rack_location'] as const) {
    const value = optionalText(input[field]);
    if (value === undefined) continue;
    if (value !== null && typeof value !== 'string') errors.push({ field, message: 'Harus berupa teks.' });
    else if (value !== null && value.length > 50) errors.push({ field, message: 'Maksimal 50 karakter.' });
    else clean[field] = value;
  }
  if (input.min_stock !== undefined) {
    if (!isInt(input.min_stock) || input.min_stock < 0 || input.min_stock > LIMIT)
      errors.push({ field: 'min_stock', message: 'Stok minimum harus bilangan bulat 0–1.000.000.' });
    else clean.min_stock = input.min_stock;
  }
  if (input.is_active !== undefined) {
    if (typeof input.is_active !== 'boolean') errors.push({ field: 'is_active', message: 'Harus true atau false.' });
    else clean.is_active = input.is_active;
  }
  return { clean, errors };
}

// ---------- Implementasi ----------

export function createMockApi(options: MockOptions = {}): MockApi {
  const seed = options.seed ?? DEFAULT_SEED;
  const today = options.today ?? todayInJakarta;
  const now = options.now ?? (() => new Date());
  const user: User = { id: 1, username: MOCK_CREDENTIALS.username };

  let items: MockItemRow[] = [];
  let transactions: MockTransactionRow[] = [];
  let loggedIn = true;
  let pendingFailure: { code: SimulatedError; message?: string; details?: unknown } | null = null;

  function reset() {
    items = structuredClone(seed.items);
    transactions = structuredClone(seed.transactions);
    loggedIn = options.loggedIn ?? true;
    pendingFailure = null;
  }
  reset();

  const nextId = (rows: { id: number }[]) => rows.reduce((max, r) => Math.max(max, r.id), 0) + 1;

  function delay(): Promise<void> {
    const d = options.delayMs ?? 300;
    const ms = Array.isArray(d) ? d[0] + Math.random() * (d[1] - d[0]) : d;
    return sleep(ms);
  }

  /** Bungkus tiap method: jeda, error paksaan, cek login, lalu kembalikan salinan data. */
  async function call<T>(fn: () => T, opts: { auth?: boolean } = {}): Promise<T> {
    await delay();
    if (pendingFailure) {
      const { code, message, details } = pendingFailure;
      pendingFailure = null;
      const preset = SIMULATED[code];
      fail(preset.status, code, message ?? preset.message, details ?? preset.details);
    }
    if (opts.auth !== false && !loggedIn) fail(401, 'UNAUTHENTICATED', 'Silakan login terlebih dahulu.');
    return structuredClone(fn());
  }

  // --- Proyeksi baris → objek kontrak ---

  function stockOf(itemId: number, upToDate?: DateString): number {
    return transactions
      .filter((t) => t.item_id === itemId && (upToDate === undefined || t.trx_date <= upToDate))
      .reduce((sum, t) => sum + t.qty_delta, 0);
  }

  function toItem(row: MockItemRow): Item {
    const stock = stockOf(row.id);
    return { ...row, stock, is_low_stock: row.is_active && row.min_stock > 0 && stock <= row.min_stock };
  }

  function toTransaction(row: MockTransactionRow): Transaction {
    const item = findItemRow(row.item_id);
    return {
      id: row.id,
      item: { id: item.id, sku: item.sku, name: item.name },
      type: row.type,
      quantity: Math.abs(row.qty_delta),
      qty_delta: row.qty_delta,
      trx_date: row.trx_date,
      note: row.note,
      created_at: row.created_at,
    };
  }

  function findItemRow(id: number): MockItemRow {
    return items.find((i) => i.id === id) ?? fail(404, 'NOT_FOUND', 'Barang tidak ditemukan.');
  }

  function assertSkuFree(sku: string, exceptId?: number) {
    const taken = items.some((i) => i.id !== exceptId && i.sku.toLowerCase() === sku.toLowerCase());
    if (taken) fail(409, 'SKU_ALREADY_EXISTS', `SKU ${sku} sudah dipakai barang lain.`);
  }

  /** Saldo berjalan per akhir hari di setiap tanggal ≥ trx_date (docs/erd.md, aturan stok). */
  function assertStockSufficient(item: MockItemRow, qtyDelta: number, trxDate: DateString) {
    if (qtyDelta >= 0) return;
    const later = transactions.filter((t) => t.item_id === item.id && t.trx_date > trxDate).map((t) => t.trx_date);
    const dates = [...new Set([trxDate, ...later])].sort();
    for (const d of dates) {
      const available = stockOf(item.id, d);
      if (available + qtyDelta < 0) {
        const requested = Math.abs(qtyDelta);
        fail(422, 'INSUFFICIENT_STOCK', `Stok ${item.sku} tidak cukup pada ${d}: tersedia ${available}, diminta ${requested}.`, {
          item_id: item.id,
          requested,
          shortfall_date: d,
          available_on_date: available,
        } satisfies InsufficientStockDetails);
      }
    }
  }

  // --- Sorting ---

  function compareItems(sort: string) {
    const desc = sort.startsWith('-');
    const field = (desc ? sort.slice(1) : sort) as ItemSortField;
    const dir = desc ? -1 : 1;
    return (a: Item, b: Item) => {
      const va = a[field];
      const vb = b[field];
      const cmp =
        typeof va === 'number' && typeof vb === 'number'
          ? va - vb
          : String(va ?? '').localeCompare(String(vb ?? ''), 'id', { sensitivity: 'base' });
      return cmp * dir || a.id - b.id;
    };
  }

  const ITEM_SORTS = new Set(['sku', 'name', 'category', 'rack_location', 'stock']);

  // --- API ---

  const api: MockApi = {
    failNext(code, override) {
      pendingFailure = { code, ...override };
    },
    reset,

    login: (input: LoginInput) =>
      call<AuthResponse>(
        () => {
          const ok = input.username?.trim() === MOCK_CREDENTIALS.username && input.password === MOCK_CREDENTIALS.password;
          if (!ok) fail(401, 'INVALID_CREDENTIALS', 'Username atau password salah.');
          loggedIn = true;
          return { user };
        },
        { auth: false },
      ),

    logout: () =>
      call(
        () => {
          loggedIn = false;
        },
        { auth: false },
      ),

    me: () => call<AuthResponse>(() => ({ user })),

    getDashboard: () =>
      call<Dashboard>(() => {
        const active = items.filter((i) => i.is_active).map(toItem);
        const recent = [...transactions]
          .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
          .slice(0, 10)
          .map(toTransaction);
        return {
          active_items: active.length,
          low_stock_items: active.filter((i) => i.is_low_stock).length,
          recent_transactions: recent,
        };
      }),

    listItems: (query: ItemListQuery = {}) =>
      call<ListResponse<Item>>(() => {
        const status = query.status ?? 'active';
        const sort = query.sort ?? 'sku';
        const errors: FieldError[] = [];
        if (!['active', 'inactive', 'all'].includes(status)) errors.push({ field: 'status', message: 'Status tidak dikenal.' });
        if (!ITEM_SORTS.has(sort.replace(/^-/, ''))) errors.push({ field: 'sort', message: 'Urutan tidak dikenal.' });
        failValidation(errors);

        const q = query.q?.trim().toLowerCase();
        const data = items
          .filter((i) => status === 'all' || i.is_active === (status === 'active'))
          .filter((i) => !query.category || i.category === query.category)
          .map(toItem)
          .filter((i) => !query.low_stock || i.is_low_stock)
          .filter((i) => !q || i.sku.toLowerCase().includes(q) || i.name.toLowerCase().includes(q))
          .sort(compareItems(sort));
        return { data };
      }),

    getItemSuggestions: () =>
      call<ItemSuggestions>(() => {
        const distinct = (values: (string | null)[]) =>
          [...new Set(values.filter((v): v is string => v !== null))].sort((a, b) => a.localeCompare(b, 'id'));
        return {
          categories: distinct(items.map((i) => i.category)),
          rack_locations: distinct(items.map((i) => i.rack_location)),
        };
      }),

    getItem: (id: number) => call<Item>(() => toItem(findItemRow(id))),

    createItem: (input: CreateItemInput) =>
      call<Item>(() => {
        const { clean, errors } = validateItem(input, false);
        failValidation(errors);
        assertSkuFree(clean.sku!);
        const ts = now().toISOString();
        const row: MockItemRow = {
          id: nextId(items),
          sku: clean.sku!,
          name: clean.name!,
          category: clean.category ?? null,
          rack_location: clean.rack_location ?? null,
          min_stock: clean.min_stock ?? 0,
          is_active: clean.is_active ?? true,
          created_at: ts,
          updated_at: ts,
        };
        items.push(row);
        return toItem(row);
      }),

    updateItem: (id: number, input: UpdateItemInput) =>
      call<Item>(() => {
        const row = findItemRow(id);
        const { clean, errors } = validateItem(input, true);
        failValidation(errors);
        if (clean.sku !== undefined) assertSkuFree(clean.sku, id);
        Object.assign(row, clean, { updated_at: now().toISOString() });
        return toItem(row);
      }),

    listTransactions: (query: TransactionListQuery = {}) =>
      call<PaginatedResponse<Transaction>>(() => {
        const page = query.page ?? 1;
        const pageSize = query.page_size ?? 50;
        const sort = query.sort ?? '-trx_date';
        const types = query.type === undefined ? [] : Array.isArray(query.type) ? query.type : [query.type];

        const errors: FieldError[] = [];
        if (!isInt(page) || page < 1) errors.push({ field: 'page', message: 'Halaman minimal 1.' });
        if (!isInt(pageSize) || pageSize < 1 || pageSize > 200)
          errors.push({ field: 'page_size', message: 'Jumlah per halaman harus 1–200.' });
        for (const field of ['from', 'to'] as const) {
          const v = query[field];
          if (v !== undefined && !isValidDate(v)) errors.push({ field, message: 'Format tanggal harus YYYY-MM-DD.' });
        }
        if (query.from && query.to && query.from > query.to)
          errors.push({ field: 'from', message: 'Tanggal awal tidak boleh setelah tanggal akhir.' });
        if (types.some((t) => !['IN', 'OUT', 'ADJUST'].includes(t)))
          errors.push({ field: 'type', message: 'Jenis transaksi tidak dikenal.' });
        if (!['trx_date', '-trx_date', '-created_at'].includes(sort))
          errors.push({ field: 'sort', message: 'Urutan tidak dikenal.' });
        failValidation(errors);

        const filtered = transactions
          .filter((t) => query.item_id === undefined || t.item_id === query.item_id)
          .filter((t) => types.length === 0 || types.includes(t.type))
          .filter((t) => !query.from || t.trx_date >= query.from)
          .filter((t) => !query.to || t.trx_date <= query.to)
          .sort((a, b) => {
            if (sort === '-created_at') return b.created_at.localeCompare(a.created_at) || b.id - a.id;
            const dir = sort === 'trx_date' ? 1 : -1;
            return (a.trx_date.localeCompare(b.trx_date) || a.id - b.id) * dir;
          });

        const start = (page - 1) * pageSize;
        return {
          data: filtered.slice(start, start + pageSize).map(toTransaction),
          meta: { page, page_size: pageSize, total: filtered.length },
        };
      }),

    getTransaction: (id: number) =>
      call<Transaction>(() => {
        const row = transactions.find((t) => t.id === id) ?? fail(404, 'NOT_FOUND', 'Transaksi tidak ditemukan.');
        return toTransaction(row);
      }),

    createTransaction: (input: CreateTransactionInput) =>
      call<CreateTransactionResponse>(() => {
        const errors: FieldError[] = [];
        const type = input.type;
        const trxDate = input.trx_date ?? today();
        const rawNote = optionalText(input.note) ?? null;
        const note = typeof rawNote === 'string' ? rawNote : null;
        if (rawNote !== null && typeof rawNote !== 'string') errors.push({ field: 'note', message: 'Keterangan harus berupa teks.' });

        if (!isInt(input.item_id)) errors.push({ field: 'item_id', message: 'Barang wajib dipilih.' });
        if (!['IN', 'OUT', 'ADJUST'].includes(type)) errors.push({ field: 'type', message: 'Jenis transaksi tidak dikenal.' });

        const q = input.quantity;
        if (!isInt(q)) errors.push({ field: 'quantity', message: 'Jumlah harus bilangan bulat.' });
        else if (Math.abs(q) > LIMIT) errors.push({ field: 'quantity', message: 'Jumlah maksimal 1.000.000.' });
        else if (type === 'ADJUST' && q === 0) errors.push({ field: 'quantity', message: 'Jumlah penyesuaian tidak boleh 0.' });
        else if (type !== 'ADJUST' && q <= 0) errors.push({ field: 'quantity', message: 'Jumlah harus lebih dari 0.' });

        if (!isValidDate(trxDate)) errors.push({ field: 'trx_date', message: 'Format tanggal harus YYYY-MM-DD.' });
        else if (trxDate > today()) errors.push({ field: 'trx_date', message: 'Tanggal transaksi tidak boleh di masa depan.' });

        if (note !== null && note.length > 255) errors.push({ field: 'note', message: 'Keterangan maksimal 255 karakter.' });
        if (type === 'ADJUST' && note === null) errors.push({ field: 'note', message: 'Alasan penyesuaian wajib diisi.' });
        failValidation(errors);

        const item = findItemRow(input.item_id);
        if (!item.is_active) fail(422, 'ITEM_INACTIVE', `Barang ${item.sku} nonaktif dan tidak bisa dicatat transaksinya.`);

        const qtyDelta = type === 'OUT' ? -q : q;
        assertStockSufficient(item, qtyDelta, trxDate);

        const row: MockTransactionRow = {
          id: nextId(transactions),
          item_id: item.id,
          type,
          qty_delta: qtyDelta,
          trx_date: trxDate,
          note,
          created_at: now().toISOString(),
        };
        transactions.push(row);
        return { transaction: toTransaction(row), item: toItem(item) };
      }),
  };

  return api;
}

/** Instance bersama untuk development UI. */
export const mockApi = createMockApi();
