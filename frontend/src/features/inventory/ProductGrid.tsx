import { AlertCircle, PackageOpen } from 'lucide-react';
import type { Product } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { ProductCard, ProductCardSkeleton, type StockAction } from './ProductCard';

export interface ProductGridProps {
  products?: Product[];
  /** Tampilkan kerangka kartu. Diutamakan di atas error dan data. */
  loading?: boolean;
  /** Pesan error (mis. `ApiError.message`). Diutamakan di atas data. */
  error?: string | null;
  /** Jika diisi, state error menampilkan tombol "Coba lagi". */
  onRetry?: () => void;
  /** Diteruskan ke tiap kartu (tombol Masuk/Keluar). */
  onTransaction?: (product: Product, type: StockAction) => void;
  /** Jumlah kartu kerangka saat loading. Default 8. */
  skeletonCount?: number;
  /** Teks saat tidak ada barang, mis. hasil pencarian kosong. */
  emptyMessage?: string;
  className?: string;
}

const GRID = 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';

export function ProductGrid({
  products = [],
  loading = false,
  error = null,
  onRetry,
  onTransaction,
  skeletonCount = 8,
  emptyMessage = 'Belum ada barang.',
  className,
}: ProductGridProps) {
  if (loading) {
    return (
      <div role="status" aria-busy="true" aria-label="Memuat barang" className={cn(GRID, className)}>
        <span className="sr-only">Memuat barang…</span>
        {Array.from({ length: skeletonCount }, (_, i) => (
          <ProductCardSkeleton key={i} />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <Card role="alert" className={cn('border-destructive/50', className)}>
        <CardContent className="flex flex-col items-center gap-3 py-6 text-center">
          <AlertCircle className="size-8 text-destructive" aria-hidden="true" />
          <div>
            <p className="font-medium">Gagal memuat barang</p>
            <p className="text-sm text-muted-foreground">{error}</p>
          </div>
          {onRetry && (
            <Button variant="outline" className="min-h-11 min-w-11" onClick={onRetry}>
              Coba lagi
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  if (products.length === 0) {
    return (
      <Card className={className}>
        <CardContent className="flex flex-col items-center gap-3 py-6 text-center text-muted-foreground">
          <PackageOpen className="size-8" aria-hidden="true" />
          <p>{emptyMessage}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <ul className={cn(GRID, className)} aria-label="Daftar barang">
      {products.map((product) => (
        <li key={product.id}>
          <ProductCard product={product} onTransaction={onTransaction} />
        </li>
      ))}
    </ul>
  );
}
