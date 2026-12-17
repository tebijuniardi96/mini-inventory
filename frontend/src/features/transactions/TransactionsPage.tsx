import { useCallback, useEffect, useId, useState } from 'react';
import { transactionsExportUrl } from '@/api/export';
import type { InventoryApi, Item, PageMeta, Transaction, TransactionListQuery, TransactionType } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DownloadCsvButton } from '../common/DownloadCsvButton';
import { TYPE_LABEL } from './format';
import { TransactionTable } from './TransactionTable';

// Tetap diekspor dari sini agar impor lama tidak berubah.
export { formatDate, formatDelta, TYPE_LABEL } from './format';

export const PAGE_SIZE = 20;

interface Filters {
  item_id: string;
  type: '' | TransactionType;
  from: string;
  to: string;
}
const NO_FILTERS: Filters = { item_id: '', type: '', from: '', to: '' };

function toQuery(f: Filters, page: number): TransactionListQuery {
  return {
    item_id: f.item_id ? Number(f.item_id) : undefined,
    type: f.type || undefined,
    from: f.from || undefined,
    to: f.to || undefined,
    page,
    page_size: PAGE_SIZE,
  };
}

export interface TransactionsPageProps {
  api: InventoryApi;
  /** Tombol unduh CSV aktif hanya jika ada backend sungguhan. */
  canExport?: boolean;
}

/** US-10 riwayat transaksi + US-11 ekspor CSV. */
export function TransactionsPage({ api, canExport = false }: TransactionsPageProps) {
  const uid = useId();
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Transaction[]>([]);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<Item[]>([]);

  const rangeError = filters.from && filters.to && filters.from > filters.to ? 'Tanggal awal tidak boleh setelah tanggal akhir.' : null;

  const load = useCallback(async () => {
    if (rangeError) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.listTransactions(toQuery(filters, page));
      setRows(res.data);
      setMeta(res.meta);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Gagal memuat riwayat transaksi.');
    } finally {
      setLoading(false);
    }
  }, [api, filters, page, rangeError]);

  useEffect(() => {
    void load();
  }, [load]);

  // Daftar barang untuk filter (termasuk nonaktif, karena riwayatnya tetap ada).
  useEffect(() => {
    api.listItems({ status: 'all' }).then(({ data }) => setItems(data), () => {});
  }, [api]);

  function setFilter<K extends keyof Filters>(key: K, value: Filters[K]) {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(1);
  }

  const totalPages = meta ? Math.max(1, Math.ceil(meta.total / meta.page_size)) : 1;
  const id = (name: string) => `${uid}-${name}`;
  const selectClass =
    'min-h-11 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50';

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Riwayat transaksi</h1>
        <DownloadCsvButton
          href={transactionsExportUrl(toQuery(filters, 1))}
          ariaLabel="Unduh CSV riwayat transaksi"
          enabled={canExport && !rangeError}
        />
      </div>

      <Card>
        <CardContent>
          <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => e.preventDefault()} aria-label="Filter riwayat">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={id('item')}>Barang</Label>
              <select id={id('item')} className={selectClass} value={filters.item_id} onChange={(e) => setFilter('item_id', e.target.value)}>
                <option value="">Semua barang</option>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.sku} — {i.name}
                    {i.is_active ? '' : ' (nonaktif)'}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={id('type')}>Jenis</Label>
              <select
                id={id('type')}
                className={selectClass}
                value={filters.type}
                onChange={(e) => setFilter('type', e.target.value as Filters['type'])}
              >
                <option value="">Semua jenis</option>
                {(Object.keys(TYPE_LABEL) as TransactionType[]).map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={id('from')}>Dari tanggal</Label>
              <Input id={id('from')} type="date" className="min-h-11" value={filters.from} onChange={(e) => setFilter('from', e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={id('to')}>Sampai tanggal</Label>
              <Input
                id={id('to')}
                type="date"
                className="min-h-11"
                value={filters.to}
                aria-invalid={rangeError ? true : undefined}
                aria-describedby={rangeError ? id('range-error') : undefined}
                onChange={(e) => setFilter('to', e.target.value)}
              />
            </div>
            {rangeError && (
              <p id={id('range-error')} className="text-sm text-destructive sm:col-span-2 lg:col-span-4">
                {rangeError}
              </p>
            )}
            {Object.values(filters).some(Boolean) && (
              <div className="sm:col-span-2 lg:col-span-4">
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11"
                  onClick={() => {
                    setFilters(NO_FILTERS);
                    setPage(1);
                  }}
                >
                  Hapus filter
                </Button>
              </div>
            )}
          </form>
        </CardContent>
      </Card>

      {error ? (
        <Card role="alert" className="border-destructive/50">
          <CardContent className="flex flex-col items-center gap-3 py-6 text-center">
            <p className="font-medium">Gagal memuat riwayat</p>
            <p className="text-sm text-muted-foreground">{error}</p>
            <Button variant="outline" className="min-h-11" onClick={() => void load()}>
              Coba lagi
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="flex flex-col gap-4">
            <TransactionTable rows={rows} ariaLabel="Riwayat transaksi" loading={loading} />

            {loading && <span role="status" aria-label="Memuat riwayat" className="sr-only">Memuat riwayat…</span>}

            {!loading && rows.length === 0 && !rangeError && (
              <p className="py-6 text-center text-muted-foreground">Tidak ada transaksi yang cocok.</p>
            )}

            {meta && meta.total > 0 && (
              <nav aria-label="Halaman riwayat" className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  Halaman {meta.page} dari {totalPages} · {meta.total.toLocaleString('id-ID')} transaksi
                </p>
                <div className="flex gap-2">
                  <Button variant="outline" className="min-h-11" disabled={loading || page <= 1} onClick={() => setPage((p) => p - 1)}>
                    Sebelumnya
                  </Button>
                  <Button variant="outline" className="min-h-11" disabled={loading || page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                    Berikutnya
                  </Button>
                </div>
              </nav>
            )}
          </CardContent>
        </Card>
      )}
    </main>
  );
}
