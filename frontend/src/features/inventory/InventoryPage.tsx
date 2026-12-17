import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { ApiError } from '@/api/client';
import type { CreateTransactionResponse, FieldError, InventoryApi, ItemSuggestions, Product } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { itemsExportUrl } from '@/api/export';
import { DownloadCsvButton } from '../common/DownloadCsvButton';
import { TransactionDialog } from '../transactions/TransactionDialog';
import { formatDelta } from '../transactions/TransactionsPage';
import type { StockAction } from './ProductCard';
import { ProductGrid } from './ProductGrid';

type FieldName = 'sku' | 'name' | 'category' | 'rack_location' | 'initial_stock' | 'min_stock';
type FormValues = Record<FieldName, string>;
type FieldErrors = Partial<Record<FieldName, string>>;

const EMPTY_FORM: FormValues = { sku: '', name: '', category: '', rack_location: '', initial_stock: '', min_stock: '' };
const FIELDS = new Set<string>(Object.keys(EMPTY_FORM));

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

/** Petakan ApiError ke pesan per field (409 SKU, 422 validasi) atau pesan umum. */
function toFormErrors(err: unknown): { fields: FieldErrors; form: string | null } {
  if (err instanceof ApiError && err.code === 'SKU_ALREADY_EXISTS') return { fields: { sku: err.message }, form: null };
  if (err instanceof ApiError && err.code === 'VALIDATION_ERROR' && Array.isArray(err.details)) {
    const fields: FieldErrors = {};
    const others: string[] = [];
    for (const d of err.details as FieldError[]) {
      if (FIELDS.has(d.field)) fields[d.field as FieldName] ??= d.message;
      else others.push(d.message);
    }
    return { fields, form: others.length > 0 ? others.join(' ') : null };
  }
  return { fields: {}, form: errorMessage(err, 'Gagal menyimpan barang.') };
}

const optionalNumber = (value: string) => (value.trim() === '' ? undefined : Number(value));

export interface InventoryPageProps {
  /** Sumber data: mock (src/api/mock.ts) atau klien HTTP sungguhan. */
  api: InventoryApi;
  /** Tombol unduh CSV stok aktif hanya jika ada backend sungguhan. */
  canExport?: boolean;
  /** Tanggal hari ini untuk form transaksi. Untuk test. */
  today?: () => string;
}

export function InventoryPage({ api, canExport = false, today }: InventoryPageProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<ItemSuggestions>({ categories: [], rack_locations: [] });

  const [values, setValues] = useState<FormValues>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Form transaksi dari tombol Masuk/Keluar di kartu.
  const [target, setTarget] = useState<{ product: Product; type: StockAction; key: number } | null>(null);
  const [trxNotice, setTrxNotice] = useState<string | null>(null);

  function handleTransactionSaved({ transaction, item }: CreateTransactionResponse) {
    setTarget(null);
    // Stok terbaru dari respons server; barang yang kini nonaktif tetap diganti di tempat.
    setProducts((list) => list.map((p) => (p.id === item.id ? item : p)));
    const what =
      transaction.type === 'ADJUST'
        ? `Penyesuaian ${formatDelta(transaction.qty_delta)}` // bertanda: +2 / -2
        : `${transaction.type === 'IN' ? 'Barang masuk' : 'Barang keluar'} ${transaction.quantity.toLocaleString('id-ID')}`;
    setTrxNotice(`${what} ${item.name} dicatat. Stok sekarang ${item.stock.toLocaleString('id-ID')}.`);
  }

  /** `background`: muat ulang tanpa skeleton (mis. setelah menyimpan) agar daftar tidak berkedip. */
  const load = useCallback(async ({ background = false } = {}) => {
    if (!background) setLoading(true);
    setLoadError(null);
    try {
      const { data } = await api.listItems();
      setProducts(data);
    } catch (err) {
      setLoadError(errorMessage(err, 'Gagal memuat data barang.'));
    } finally {
      setLoading(false);
    }
    // Saran isian bersifat pelengkap; kegagalannya tidak mengganggu halaman.
    api.getItemSuggestions().then(setSuggestions, () => {});
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  function setField(field: FieldName, value: string) {
    setValues((v) => ({ ...v, [field]: value }));
    setFieldErrors((e) => ({ ...e, [field]: undefined }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setSuccess(null);

    const initialStock = values.initial_stock.trim() === '' ? 0 : Number(values.initial_stock);
    if (!Number.isInteger(initialStock) || initialStock < 0) {
      setFieldErrors({ initial_stock: 'Stok awal harus bilangan bulat 0 atau lebih.' });
      return;
    }

    setSubmitting(true);
    try {
      let item;
      try {
        item = await api.createItem({
          sku: values.sku,
          name: values.name,
          category: values.category,
          rack_location: values.rack_location,
          min_stock: optionalNumber(values.min_stock),
        });
      } catch (err) {
        const { fields, form } = toFormErrors(err);
        setFieldErrors(fields);
        setFormError(form);
        return;
      }

      // Kontrak: barang baru selalu stok 0; stok awal dicatat sebagai ADJUST "Stok awal".
      if (initialStock > 0) {
        try {
          await api.createTransaction({ item_id: item.id, type: 'ADJUST', quantity: initialStock, note: 'Stok awal' });
        } catch (err) {
          setFormError(`Barang ${item.name} tersimpan, tetapi stok awal gagal dicatat: ${errorMessage(err, 'kesalahan tidak diketahui')}`);
          setValues(EMPTY_FORM);
          await load({ background: true });
          return;
        }
      }

      setValues(EMPTY_FORM);
      setFieldErrors({});
      setSuccess(
        initialStock > 0 ? `Barang ${item.name} ditambahkan dengan stok awal ${initialStock}.` : `Barang ${item.name} ditambahkan.`,
      );
      await load({ background: true });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-6">
      <h1 className="text-2xl font-semibold tracking-tight">Inventaris</h1>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Tambah barang</h2>
          </CardTitle>
          <CardDescription>Stok awal dicatat sebagai penyesuaian "Stok awal".</CardDescription>
        </CardHeader>
        <CardContent>
          <form noValidate onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <TextField id="sku" label="SKU" value={values.sku} error={fieldErrors.sku} onChange={setField} />
            <TextField id="name" label="Nama barang" value={values.name} error={fieldErrors.name} onChange={setField} />
            <TextField
              id="category"
              label="Kategori"
              value={values.category}
              error={fieldErrors.category}
              onChange={setField}
              suggestions={suggestions.categories}
            />
            <TextField
              id="rack_location"
              label="Lokasi rak"
              value={values.rack_location}
              error={fieldErrors.rack_location}
              onChange={setField}
              suggestions={suggestions.rack_locations}
            />
            <TextField
              id="initial_stock"
              label="Stok awal"
              type="number"
              value={values.initial_stock}
              error={fieldErrors.initial_stock}
              onChange={setField}
            />
            <TextField
              id="min_stock"
              label="Stok minimum"
              type="number"
              value={values.min_stock}
              error={fieldErrors.min_stock}
              onChange={setField}
            />

            <div className="flex flex-col gap-2 sm:col-span-2 lg:col-span-3">
              {formError && (
                <p role="alert" className="text-sm text-destructive">
                  {formError}
                </p>
              )}
              {success && (
                <p role="status" aria-label="Pesan berhasil" className="text-sm text-muted-foreground">
                  {success}
                </p>
              )}
              <Button type="submit" className="min-h-11 min-w-11 self-start" disabled={submitting}>
                {submitting ? 'Menyimpan…' : 'Simpan barang'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <section aria-labelledby="daftar-barang" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="daftar-barang" className="text-lg font-semibold">
            Daftar barang
          </h2>
          {/* Sama dengan daftar di layar: barang aktif (default GET /items). */}
          <DownloadCsvButton href={itemsExportUrl()} ariaLabel="Unduh CSV stok" enabled={canExport} />
        </div>
        {trxNotice && (
          <p role="status" aria-label="Pesan transaksi" className="rounded-md bg-muted p-3 text-sm">
            {trxNotice}
          </p>
        )}
        <ProductGrid
          products={products}
          loading={loading}
          error={loadError}
          onRetry={() => void load()}
          onTransaction={(product, type) => {
            setTrxNotice(null);
            setTarget({ product, type, key: Date.now() });
          }}
        />
        {target && (
          <TransactionDialog
            key={target.key}
            api={api}
            product={target.product}
            initialType={target.type}
            onClose={() => setTarget(null)}
            onSaved={handleTransactionSaved}
            today={today}
          />
        )}
      </section>
    </main>
  );
}

interface TextFieldProps {
  id: FieldName;
  label: string;
  value: string;
  error?: string;
  type?: 'text' | 'number';
  suggestions?: string[];
  onChange: (field: FieldName, value: string) => void;
}

function TextField({ id, label, value, error, type = 'text', suggestions, onChange }: TextFieldProps) {
  const uid = useId();
  const inputId = `${uid}-${id}`;
  const errorId = `${inputId}-error`;
  const listId = suggestions ? `${inputId}-suggestions` : undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={inputId}>{label}</Label>
      <Input
        id={inputId}
        type={type}
        inputMode={type === 'number' ? 'numeric' : undefined}
        min={type === 'number' ? 0 : undefined}
        value={value}
        list={listId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={cn('min-h-11')}
        onChange={(e) => onChange(id, e.target.value)}
      />
      {suggestions && (
        <datalist id={listId}>
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      )}
      {error && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
