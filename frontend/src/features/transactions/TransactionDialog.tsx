import { useId, useState, type FormEvent } from 'react';
import { ApiError } from '@/api/client';
import type { CreateTransactionResponse, FieldError, InventoryApi, Product, TransactionType } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { TYPE_LABEL } from './TransactionsPage';

const MAX_QTY = 1_000_000;

/** Tanggal hari ini (YYYY-MM-DD) menurut jam komputer toko. */
export const todayLocal = () => new Intl.DateTimeFormat('en-CA').format(new Date());

type Field = 'type' | 'quantity' | 'trx_date' | 'note';
type FieldErrors = Partial<Record<Field, string>>;

export interface TransactionDialogProps {
  api: Pick<InventoryApi, 'createTransaction'>;
  /** Barang yang dicatat; null = dialog tertutup. */
  product: Product | null;
  /** Jenis awal (dari tombol Masuk/Keluar di kartu). */
  initialType: TransactionType;
  onClose: () => void;
  onSaved: (result: CreateTransactionResponse) => void;
  /** Untuk test. Default: tanggal lokal komputer. */
  today?: () => string;
}

/**
 * Form barang masuk / keluar / penyesuaian (US-05, US-06, US-07). Kontrak §3.4 POST /transactions.
 * Render dengan `key` per barang+jenis agar isian mulai dari awal setiap kali dibuka.
 */
export function TransactionDialog({ api, product, initialType, onClose, onSaved, today = todayLocal }: TransactionDialogProps) {
  const uid = useId();
  const [type, setType] = useState<TransactionType>(initialType);
  const [quantity, setQuantity] = useState('');
  const [trxDate, setTrxDate] = useState(today);
  const [note, setNote] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!product) return null;
  const stock = product.stock;

  const qty = Number(quantity);
  const delta = quantity.trim() === '' || !Number.isInteger(qty) ? null : type === 'OUT' ? -qty : qty;
  const isAdjust = type === 'ADJUST';

  function validate(): FieldErrors {
    const e: FieldErrors = {};
    if (quantity.trim() === '' || !Number.isInteger(qty)) e.quantity = 'Jumlah harus bilangan bulat.';
    else if (Math.abs(qty) > MAX_QTY) e.quantity = 'Jumlah maksimal 1.000.000.';
    else if (isAdjust && qty === 0) e.quantity = 'Perubahan stok tidak boleh 0.';
    else if (!isAdjust && qty <= 0) e.quantity = 'Jumlah harus lebih dari 0.';
    // Saldo akhir juga harus ≥ 0, jadi stok sekarang adalah batas atas pengurangan (server tetap cek per tanggal).
    else if (stock + (delta ?? 0) < 0) e.quantity = `Stok tidak cukup: tersedia ${stock.toLocaleString('id-ID')}.`;

    if (!trxDate) e.trx_date = 'Tanggal wajib diisi.';
    else if (trxDate > today()) e.trx_date = 'Tanggal transaksi tidak boleh di masa depan.';

    if (isAdjust && !note.trim()) e.note = 'Alasan penyesuaian wajib diisi.';
    else if (note.trim().length > 255) e.note = 'Keterangan maksimal 255 karakter.';
    return e;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0 || !product) return;

    setSubmitting(true);
    try {
      const result = await api.createTransaction({
        item_id: product.id,
        type,
        quantity: qty,
        trx_date: trxDate,
        note: note.trim() || null,
      });
      onSaved(result);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'VALIDATION_ERROR' && Array.isArray(err.details)) {
        const next: FieldErrors = {};
        const other: string[] = [];
        for (const d of err.details as FieldError[]) {
          if (['type', 'quantity', 'trx_date', 'note'].includes(d.field)) next[d.field as Field] ??= d.message;
          else other.push(d.message);
        }
        setFieldErrors(next);
        if (other.length) setFormError(other.join(' '));
      } else if (err instanceof ApiError && err.code === 'INSUFFICIENT_STOCK') {
        // Pesan server menyebut tanggal saat stok tidak cukup (bisa tanggal sesudah trx_date).
        setFieldErrors({ quantity: err.message });
      } else {
        setFormError(err instanceof Error && err.message ? err.message : 'Gagal menyimpan transaksi.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  const id = (name: string) => `${uid}-${name}`;
  const describedBy = (field: Field, hint?: boolean) =>
    [fieldErrors[field] && id(`${field}-error`), hint && id(`${field}-hint`)].filter(Boolean).join(' ') || undefined;
  const errorText = (field: Field) =>
    fieldErrors[field] && (
      <p id={id(`${field}-error`)} className="text-sm text-destructive">
        {fieldErrors[field]}
      </p>
    );
  const selectClass =
    'min-h-11 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50';
  const after = delta === null ? null : stock + delta;

  return (
    <Dialog open onOpenChange={(open) => !open && !submitting && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Catat transaksi — {product.name}</DialogTitle>
          <DialogDescription>
            {product.sku} · Stok saat ini: <span className="font-medium text-foreground">{stock.toLocaleString('id-ID')}</span>
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={id('type')}>Jenis</Label>
            <select
              id={id('type')}
              className={selectClass}
              value={type}
              onChange={(e) => {
                setType(e.target.value as TransactionType);
                setFieldErrors({});
              }}
            >
              {(Object.keys(TYPE_LABEL) as TransactionType[]).map((t) => (
                <option key={t} value={t} disabled={t === 'OUT' && stock <= 0}>
                  {TYPE_LABEL[t]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={id('quantity')}>{isAdjust ? 'Perubahan stok' : 'Jumlah'}</Label>
            <Input
              id={id('quantity')}
              type="number"
              inputMode="numeric"
              step={1}
              min={isAdjust ? undefined : 1}
              className="min-h-11"
              value={quantity}
              aria-invalid={fieldErrors.quantity ? true : undefined}
              aria-describedby={describedBy('quantity', isAdjust)}
              onChange={(e) => {
                setQuantity(e.target.value);
                setFieldErrors((f) => ({ ...f, quantity: undefined }));
              }}
            />
            {isAdjust && (
              <p id={id('quantity-hint')} className="text-xs text-muted-foreground">
                Angka positif menambah stok, negatif (mis. -2) mengurangi.
              </p>
            )}
            {errorText('quantity')}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={id('trx_date')}>Tanggal</Label>
            <Input
              id={id('trx_date')}
              type="date"
              className="min-h-11"
              max={today()}
              value={trxDate}
              aria-invalid={fieldErrors.trx_date ? true : undefined}
              aria-describedby={describedBy('trx_date')}
              onChange={(e) => {
                setTrxDate(e.target.value);
                setFieldErrors((f) => ({ ...f, trx_date: undefined }));
              }}
            />
            {errorText('trx_date')}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={id('note')}>{isAdjust ? 'Alasan' : 'Keterangan (opsional)'}</Label>
            <Input
              id={id('note')}
              className="min-h-11"
              value={note}
              maxLength={255}
              placeholder={isAdjust ? 'Mis. hasil stock opname' : type === 'IN' ? 'Mis. kiriman supplier' : 'Mis. terjual'}
              aria-invalid={fieldErrors.note ? true : undefined}
              aria-describedby={describedBy('note')}
              onChange={(e) => {
                setNote(e.target.value);
                setFieldErrors((f) => ({ ...f, note: undefined }));
              }}
            />
            {errorText('note')}
          </div>

          {after !== null && delta !== 0 && (
            <p className={cn('text-sm', after < 0 ? 'text-destructive' : 'text-muted-foreground')} aria-live="polite">
              Stok setelah transaksi: <span className="font-medium">{after.toLocaleString('id-ID')}</span>
            </p>
          )}

          {formError && (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" className="min-h-11" disabled={submitting} onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" className="min-h-11" disabled={submitting}>
              {submitting ? 'Menyimpan…' : 'Simpan'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
