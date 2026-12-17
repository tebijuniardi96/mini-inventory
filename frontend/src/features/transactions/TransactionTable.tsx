import type { Transaction } from '@/api/types';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { formatDate, formatDelta, TYPE_LABEL } from './format';

export interface TransactionTableProps {
  rows: Transaction[];
  /** Nama tabel untuk screen reader, mis. "Riwayat transaksi". */
  ariaLabel: string;
  /** Tampilkan baris kerangka bila belum ada data. */
  loading?: boolean;
  skeletonRows?: number;
}

/** Tabel transaksi: tanggal, barang, jenis, jumlah bertanda, keterangan. Dipakai Riwayat dan Dashboard. */
export function TransactionTable({ rows, ariaLabel, loading = false, skeletonRows = 5 }: TransactionTableProps) {
  return (
    <Table aria-label={ariaLabel} aria-busy={loading || undefined}>
      <TableHeader>
        <TableRow>
          <TableHead>Tanggal</TableHead>
          <TableHead>Barang</TableHead>
          <TableHead>Jenis</TableHead>
          <TableHead className="text-right">Jumlah</TableHead>
          <TableHead>Keterangan</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {loading && rows.length === 0
          ? Array.from({ length: skeletonRows }, (_, i) => (
              <TableRow key={i} aria-hidden="true">
                {Array.from({ length: 5 }, (_, j) => (
                  <TableCell key={j}>
                    <Skeleton className="h-4 w-full" />
                  </TableCell>
                ))}
              </TableRow>
            ))
          : rows.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="whitespace-nowrap">{formatDate(t.trx_date)}</TableCell>
                <TableCell>
                  <div className="font-medium">{t.item.name}</div>
                  <div className="text-xs text-muted-foreground">{t.item.sku}</div>
                </TableCell>
                <TableCell>
                  <Badge variant={t.type === 'OUT' ? 'secondary' : t.type === 'ADJUST' ? 'outline' : 'default'}>{TYPE_LABEL[t.type]}</Badge>
                </TableCell>
                <TableCell className={cn('text-right font-medium tabular-nums', t.qty_delta < 0 && 'text-destructive')}>
                  {formatDelta(t.qty_delta)}
                </TableCell>
                <TableCell className="max-w-64 truncate text-muted-foreground" title={t.note ?? undefined}>
                  {t.note ?? '—'}
                </TableCell>
              </TableRow>
            ))}
      </TableBody>
    </Table>
  );
}
