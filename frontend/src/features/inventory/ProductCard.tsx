import { ArrowDownToLine, ArrowUpFromLine } from 'lucide-react';
import type { Product } from '@/api/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

const formatNumber = (n: number) => n.toLocaleString('id-ID');

/** Jenis yang dibuka dari kartu; penyesuaian dipilih di dalam form. */
export type StockAction = 'IN' | 'OUT';

export interface ProductCardProps {
  product: Product;
  /**
   * Dipanggil saat tombol Masuk/Keluar ditekan. Keluar nonaktif jika stok 0; keduanya nonaktif
   * untuk barang nonaktif (kontrak: ITEM_INACTIVE). Tanpa handler, tombol tidak ditampilkan.
   */
  onTransaction?: (product: Product, type: StockAction) => void;
  className?: string;
}

export function ProductCard({ product, onTransaction, className }: ProductCardProps) {
  const outOfStock = product.stock <= 0;
  const meta = [product.sku, product.rack_location && `Rak ${product.rack_location}`].filter(Boolean).join(' · ');

  return (
    <Card className={cn('h-full', !product.is_active && 'opacity-70', className)}>
      <CardHeader>
        <CardTitle className="leading-snug">{product.name}</CardTitle>
        <CardDescription>{meta}</CardDescription>
        <CardAction className="flex flex-col items-end gap-1">
          {outOfStock ? (
            <Badge variant="destructive">Habis</Badge>
          ) : (
            product.is_low_stock && <Badge variant="destructive">Stok menipis</Badge>
          )}
          {!product.is_active && <Badge variant="outline">Nonaktif</Badge>}
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-1 items-end justify-between gap-2">
        <div>
          <p className="text-sm text-muted-foreground">Stok</p>
          <p className={cn('text-2xl font-semibold tabular-nums', (outOfStock || product.is_low_stock) && 'text-destructive')}>
            {formatNumber(product.stock)}
          </p>
        </div>
        <div className="text-right text-sm text-muted-foreground">
          {product.category && <p>{product.category}</p>}
          {product.min_stock > 0 && <p>Min. {formatNumber(product.min_stock)}</p>}
        </div>
      </CardContent>

      {onTransaction && (
        <CardFooter className="grid grid-cols-2 gap-2">
          <Button
            className="min-h-11 min-w-11"
            disabled={!product.is_active}
            aria-label={`Barang masuk ${product.name}`}
            onClick={() => onTransaction(product, 'IN')}
          >
            <ArrowDownToLine aria-hidden="true" />
            Masuk
          </Button>
          <Button
            variant="outline"
            className="min-h-11 min-w-11"
            disabled={!product.is_active || outOfStock}
            aria-label={`Barang keluar ${product.name}`}
            onClick={() => onTransaction(product, 'OUT')}
          >
            <ArrowUpFromLine aria-hidden="true" />
            Keluar
          </Button>
        </CardFooter>
      )}
    </Card>
  );
}

/** Kerangka kartu saat data masih dimuat; bentuknya meniru ProductCard. */
export function ProductCardSkeleton() {
  return (
    <Card aria-hidden="true" className="h-full">
      <CardHeader>
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
      </CardHeader>
      <CardContent className="flex items-end justify-between">
        <div className="space-y-2">
          <Skeleton className="h-4 w-10" />
          <Skeleton className="h-7 w-14" />
        </div>
        <Skeleton className="h-4 w-16" />
      </CardContent>
      <CardFooter>
        <Skeleton className="h-11 w-full" />
      </CardFooter>
    </Card>
  );
}
