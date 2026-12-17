import { Download } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface DownloadCsvButtonProps {
  href: string;
  /** Teks tombol, mis. "Unduh CSV". */
  label?: string;
  /** Nama yang dibacakan screen reader, mis. "Unduh CSV stok". */
  ariaLabel?: string;
  /** false di mode data contoh: belum ada server yang bisa membuat file. */
  enabled?: boolean;
}

/** Tautan unduhan CSV yang tampil sebagai tombol (US-11). */
export function DownloadCsvButton({ href, label = 'Unduh CSV', ariaLabel, enabled = true }: DownloadCsvButtonProps) {
  if (!enabled) {
    return (
      <Button
        variant="outline"
        className="min-h-11"
        disabled
        aria-label={ariaLabel}
        title="Unduhan CSV butuh backend (VITE_API=http)."
      >
        <Download aria-hidden="true" />
        {label}
      </Button>
    );
  }
  return (
    <a href={href} download aria-label={ariaLabel} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11')}>
      <Download aria-hidden="true" />
      {label}
    </a>
  );
}
