/**
 * Tipe data API. Sumber: docs/api-contract.md — ubah kontrak dulu sebelum mengubah file ini.
 * Nama field snake_case, sama dengan JSON dari backend.
 */

// ---------- Primitif ----------

/** Tanggal lokal toko, format `YYYY-MM-DD`. */
export type DateString = string;
/** Timestamp ISO-8601 UTC, mis. `2026-12-17T02:44:49.495Z`. */
export type Timestamp = string;

export type TransactionType = 'IN' | 'OUT' | 'ADJUST';

// ---------- Error (§1.1) ----------

export type ErrorCode =
  | 'BAD_REQUEST'
  | 'UNAUTHENTICATED'
  | 'INVALID_CREDENTIALS'
  | 'NOT_FOUND'
  | 'METHOD_NOT_ALLOWED'
  | 'SKU_ALREADY_EXISTS'
  | 'VALIDATION_ERROR'
  | 'INSUFFICIENT_STOCK'
  | 'ITEM_INACTIVE'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR';

/** Detail per field untuk `VALIDATION_ERROR`. */
export interface FieldError {
  field: string;
  message: string;
}

/** Detail untuk `INSUFFICIENT_STOCK`. */
export interface InsufficientStockDetails {
  item_id: number;
  requested: number;
  shortfall_date: DateString;
  available_on_date: number;
}

export interface ApiErrorBody {
  error: {
    code: ErrorCode | (string & {});
    message: string;
    details?: FieldError[] | InsufficientStockDetails | Record<string, unknown>;
  };
}

// ---------- Pagination (§1.2) ----------

export interface ListResponse<T> {
  data: T[];
}

export interface PageMeta {
  page: number;
  page_size: number;
  total: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PageMeta;
}

// ---------- Auth (§3.1) ----------

export interface User {
  id: number;
  username: string;
}

export interface LoginInput {
  username: string;
  password: string;
}

export interface AuthResponse {
  user: User;
}

// ---------- Barang (§2.1, §3.3) ----------

export interface Item {
  id: number;
  sku: string;
  name: string;
  category: string | null;
  rack_location: string | null;
  min_stock: number;
  is_active: boolean;
  /** Read-only, dihitung server. */
  stock: number;
  /** Read-only: aktif && min_stock > 0 && stock <= min_stock. */
  is_low_stock: boolean;
  created_at: Timestamp;
  updated_at: Timestamp;
}

/**
 * Nama yang dipakai komponen UI (mis. ProductCard). Sama persis dengan `Item` di kontrak;
 * sengaja alias, bukan tipe baru, agar tidak ada dua bentuk data barang.
 */
export type Product = Item;

/** Ringkasan barang yang disisipkan di Transaction. */
export type ItemRef = Pick<Item, 'id' | 'sku' | 'name'>;

export interface CreateItemInput {
  sku: string;
  name: string;
  category?: string | null;
  rack_location?: string | null;
  min_stock?: number;
  is_active?: boolean;
}

/** PATCH: hanya field yang dikirim yang diubah. */
export type UpdateItemInput = Partial<CreateItemInput>;

export type ItemStatusFilter = 'active' | 'inactive' | 'all';
export type ItemSortField = 'sku' | 'name' | 'category' | 'rack_location' | 'stock';
export type ItemSort = ItemSortField | `-${ItemSortField}`;

export interface ItemListQuery {
  q?: string;
  category?: string;
  low_stock?: boolean;
  /** Default `active`. */
  status?: ItemStatusFilter;
  /** Default `sku`. */
  sort?: ItemSort;
}

export interface ItemSuggestions {
  categories: string[];
  rack_locations: string[];
}

// ---------- Transaksi (§2.2, §3.4) ----------

export interface Transaction {
  id: number;
  item: ItemRef;
  type: TransactionType;
  /** Jumlah absolut untuk tampilan. */
  quantity: number;
  /** Nilai bertanda yang tersimpan di DB. */
  qty_delta: number;
  trx_date: DateString;
  note: string | null;
  created_at: Timestamp;
}

/**
 * IN/OUT: `quantity` > 0. ADJUST: `quantity` bertanda (≠ 0) dan `note` wajib.
 * `trx_date` default hari ini (waktu lokal), tidak boleh di masa depan.
 */
export interface CreateTransactionInput {
  item_id: number;
  type: TransactionType;
  quantity: number;
  trx_date?: DateString;
  note?: string | null;
}

export interface CreateTransactionResponse {
  transaction: Transaction;
  /** Barang dengan stok terbaru. */
  item: Item;
}

export type TransactionSort = 'trx_date' | '-trx_date' | '-created_at';

export interface TransactionListQuery {
  item_id?: number;
  /** Satu atau beberapa jenis; dikirim ke server dipisah koma. */
  type?: TransactionType | TransactionType[];
  from?: DateString;
  to?: DateString;
  /** Default `-trx_date`. */
  sort?: TransactionSort;
  /** Default 1. */
  page?: number;
  /** Default 50, maksimum 200. */
  page_size?: number;
}

// ---------- Dashboard (§3.2) ----------

export interface Dashboard {
  active_items: number;
  low_stock_items: number;
  /** 10 transaksi terakhir dicatat (created_at DESC, id DESC). */
  recent_transactions: Transaction[];
}

// ---------- Ekspor CSV (§3.5) ----------

export type CsvDelimiter = 'semicolon' | 'comma';

// ---------- Antarmuka API ----------

/**
 * Semua operasi JSON di kontrak. Diimplementasikan oleh mock (src/api/mock.ts)
 * dan nanti oleh klien HTTP sungguhan, sehingga UI bisa memakai keduanya.
 * Ekspor CSV tidak termasuk karena berupa unduhan file (cukup URL).
 */
export interface InventoryApi {
  login(input: LoginInput): Promise<AuthResponse>;
  logout(): Promise<void>;
  me(): Promise<AuthResponse>;

  getDashboard(): Promise<Dashboard>;

  listItems(query?: ItemListQuery): Promise<ListResponse<Item>>;
  getItemSuggestions(): Promise<ItemSuggestions>;
  getItem(id: number): Promise<Item>;
  createItem(input: CreateItemInput): Promise<Item>;
  updateItem(id: number, input: UpdateItemInput): Promise<Item>;

  listTransactions(query?: TransactionListQuery): Promise<PaginatedResponse<Transaction>>;
  getTransaction(id: number): Promise<Transaction>;
  createTransaction(input: CreateTransactionInput): Promise<CreateTransactionResponse>;
}
