import type { TransactionType } from '@/api/types';

export const TYPE_LABEL: Record<TransactionType, string> = { IN: 'Masuk', OUT: 'Keluar', ADJUST: 'Penyesuaian' };

const dateFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
/** `YYYY-MM-DD` → "16 Des 2026" (tanggal lokal toko, tanpa geser zona waktu). */
export const formatDate = (d: string) => dateFormat.format(new Date(`${d}T00:00:00Z`));

/** qty_delta bertanda: "+12", "-3". */
export const formatDelta = (n: number) => `${n > 0 ? '+' : ''}${n.toLocaleString('id-ID')}`;
