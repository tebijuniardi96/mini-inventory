import { AlertTriangle, CheckCircle2, Package } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { Dashboard, InventoryApi, Item } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TransactionTable } from '../transactions/TransactionTable';

const n = (v: number) => v.toLocaleString('id-ID');

export interface DashboardPageProps {
  api: InventoryApi;
  /** Pindah ke halaman lain dari tautan "Lihat semua". */
  onNavigate?: (page: 'inventory' | 'transactions') => void;
}

/** PRD §5.5: barang aktif, barang aktif menipis, 10 transaksi terakhir; plus daftar yang perlu restok (US-09). */
export function DashboardPage({ api, onNavigate }: DashboardPageProps) {
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [lowStock, setLowStock] = useState<Item[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [dash, low] = await Promise.all([api.getDashboard(), api.listItems({ low_stock: true, sort: 'stock' })]);
      setDashboard(dash);
      setLowStock(low.data);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Gagal memuat dashboard.');
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <main className="mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-6">
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <Card role="alert" className="border-destructive/50">
          <CardContent className="flex flex-col items-center gap-3 py-6 text-center">
            <p className="font-medium">Gagal memuat dashboard</p>
            <p className="text-sm text-muted-foreground">{error}</p>
            <Button variant="outline" className="min-h-11" onClick={() => void load()}>
              Coba lagi
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  const loading = dashboard === null;
  const low = dashboard?.low_stock_items ?? 0;

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-6" aria-busy={loading || undefined}>
      <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
      {loading && (
        <span role="status" aria-label="Memuat dashboard" className="sr-only">
          Memuat dashboard…
        </span>
      )}

      {/* KPI row: angkanya adalah "grafik"-nya. Teks memakai warna teks; status memakai ikon + label. */}
      <section aria-label="Ringkasan" className="grid gap-4 sm:grid-cols-2">
        <StatTile label="Barang aktif" value={dashboard?.active_items} icon={<Package className="size-5 text-muted-foreground" aria-hidden="true" />} />
        <StatTile
          label="Stok menipis"
          value={dashboard?.low_stock_items}
          icon={
            low > 0 ? (
              <AlertTriangle className="size-5 text-destructive" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="size-5 text-muted-foreground" aria-hidden="true" />
            )
          }
          note={loading ? undefined : low > 0 ? `${n(low)} barang perlu restok` : 'Semua stok aman'}
          noteTone={low > 0 ? 'warning' : 'muted'}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle>
              <h2>Perlu restok</h2>
            </CardTitle>
            {onNavigate && (
              <Button variant="ghost" className="min-h-11" onClick={() => onNavigate('inventory')}>
                Ke inventaris
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {!loading && lowStock.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">Tidak ada barang dengan stok menipis.</p>
            ) : (
              <Table aria-label="Barang perlu restok">
                <TableHeader>
                  <TableRow>
                    <TableHead>Barang</TableHead>
                    <TableHead>Rak</TableHead>
                    <TableHead className="text-right">Stok</TableHead>
                    <TableHead className="text-right">Min.</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading
                    ? Array.from({ length: 3 }, (_, i) => (
                        <TableRow key={i} aria-hidden="true">
                          {Array.from({ length: 4 }, (_, j) => (
                            <TableCell key={j}>
                              <Skeleton className="h-4 w-full" />
                            </TableCell>
                          ))}
                        </TableRow>
                      ))
                    : lowStock.map((item) => (
                        <TableRow key={item.id}>
                          <TableCell>
                            <div className="font-medium">{item.name}</div>
                            <div className="text-xs text-muted-foreground">{item.sku}</div>
                          </TableCell>
                          <TableCell>{item.rack_location ?? '—'}</TableCell>
                          <TableCell className="text-right font-medium tabular-nums">
                            {item.stock === 0 ? (
                              <span className="inline-flex items-center gap-1 text-destructive">
                                <AlertTriangle className="size-3.5" aria-hidden="true" />
                                Habis
                              </span>
                            ) : (
                              n(item.stock)
                            )}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground">{n(item.min_stock)}</TableCell>
                        </TableRow>
                      ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0 lg:col-span-3">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle>
              <h2>Transaksi terakhir</h2>
            </CardTitle>
            {onNavigate && (
              <Button variant="ghost" className="min-h-11" onClick={() => onNavigate('transactions')}>
                Lihat semua
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {!loading && dashboard.recent_transactions.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">Belum ada transaksi.</p>
            ) : (
              <TransactionTable rows={dashboard?.recent_transactions ?? []} ariaLabel="Transaksi terakhir" loading={loading} />
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

interface StatTileProps {
  label: string;
  /** undefined = masih dimuat. */
  value: number | undefined;
  icon: React.ReactNode;
  note?: string;
  noteTone?: 'muted' | 'warning';
}

/** Stat tile: label · angka besar · catatan opsional. */
function StatTile({ label, value, icon, note, noteTone = 'muted' }: StatTileProps) {
  const id = `stat-${label.toLowerCase().replace(/\s+/g, '-')}`;
  return (
    <Card role="group" aria-labelledby={id}>
      <CardContent className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <p id={id} className="text-sm text-muted-foreground">
            {label}
          </p>
          {icon}
        </div>
        {value === undefined ? (
          <Skeleton className="h-9 w-16" />
        ) : (
          <p className="text-3xl font-semibold tabular-nums">{n(value)}</p>
        )}
        {note && <p className={noteTone === 'warning' ? 'text-sm font-medium text-destructive' : 'text-sm text-muted-foreground'}>{note}</p>}
      </CardContent>
    </Card>
  );
}
