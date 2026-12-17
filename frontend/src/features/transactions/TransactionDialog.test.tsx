import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createMockApi } from '@/api/mock';
import type { TransactionType } from '@/api/types';
import { makeProduct } from '@/test/fixtures';
import { TransactionDialog } from './TransactionDialog';

const TODAY = '2026-12-17';
// Barang id 1 di DEFAULT_SEED mock: Pulpen Hitam, stok 8.
const product = makeProduct({ id: 1, name: 'Pulpen Hitam', stock: 8 });

function setup(initialType: TransactionType = 'OUT', p = product) {
  const api = createMockApi({ delayMs: 0, today: () => TODAY });
  const spy = vi.spyOn(api, 'createTransaction');
  const onSaved = vi.fn();
  const onClose = vi.fn();
  render(<TransactionDialog api={api} product={p} initialType={initialType} onClose={onClose} onSaved={onSaved} today={() => TODAY} />);
  return { api, spy, onSaved, onClose };
}

const change = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));

describe('TransactionDialog', () => {
  it('menampilkan barang, stok saat ini, jenis awal, dan tanggal hari ini', () => {
    setup('OUT');
    expect(screen.getByRole('dialog', { name: 'Catat transaksi — Pulpen Hitam' })).toBeInTheDocument();
    expect(screen.getByText(/Stok saat ini:/)).toHaveTextContent('BRG-001 · Stok saat ini: 8');
    expect(screen.getByLabelText('Jenis')).toHaveValue('OUT');
    expect(screen.getByLabelText('Tanggal')).toHaveValue(TODAY);
    expect(screen.getByLabelText('Tanggal')).toHaveAttribute('max', TODAY);
  });

  it('barang keluar: pratinjau stok, kirim ke API, lalu onSaved dengan stok terbaru', async () => {
    const { spy, onSaved } = setup('OUT');
    change('Jumlah', '3');
    change('Keterangan (opsional)', ' Terjual ');
    expect(screen.getByText(/Stok setelah transaksi/)).toHaveTextContent('Stok setelah transaksi: 5');
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(spy).toHaveBeenCalledWith({ item_id: 1, type: 'OUT', quantity: 3, trx_date: TODAY, note: 'Terjual' });
    expect(onSaved.mock.calls[0]![0]).toMatchObject({ transaction: { qty_delta: -3 }, item: { stock: 5 } });
  });

  it('barang masuk tanpa keterangan mengirim note null', async () => {
    const { spy, onSaved } = setup('IN');
    change('Jumlah', '10');
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ type: 'IN', quantity: 10, note: null }));
  });

  it('penyesuaian bertanda (minus) dengan alasan wajib', async () => {
    const { spy, onSaved } = setup('IN');
    change('Jenis', 'ADJUST');
    expect(screen.getByLabelText('Perubahan stok')).toBeInTheDocument();
    change('Perubahan stok', '-2');
    save();
    expect(await screen.findByText('Alasan penyesuaian wajib diisi.')).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();

    change('Alasan', 'Hasil stock opname');
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onSaved.mock.calls[0]![0]).toMatchObject({ transaction: { type: 'ADJUST', qty_delta: -2 }, item: { stock: 6 } });
  });

  it.each([
    ['kosong', 'OUT', '', 'Jumlah harus bilangan bulat.'],
    ['pecahan', 'OUT', '1.5', 'Jumlah harus bilangan bulat.'],
    ['nol', 'IN', '0', 'Jumlah harus lebih dari 0.'],
    ['melebihi stok', 'OUT', '9', 'Stok tidak cukup: tersedia 8.'],
  ] as const)('validasi di browser sebelum request: %s', async (_label, type, value, message) => {
    const { spy } = setup(type);
    change(/Jumlah/, value);
    save();
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByLabelText(/Jumlah/)).toHaveAttribute('aria-invalid', 'true');
    expect(spy).not.toHaveBeenCalled();
  });

  it('tanggal di masa depan ditolak', async () => {
    const { spy } = setup('IN');
    change('Jumlah', '1');
    change('Tanggal', '2026-12-18');
    save();
    expect(await screen.findByText('Tanggal transaksi tidak boleh di masa depan.')).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
  });

  it('INSUFFICIENT_STOCK dari server (cek per tanggal) tampil di field jumlah', async () => {
    const { api, onSaved } = setup('OUT');
    api.failNext('INSUFFICIENT_STOCK', { message: 'Stok BRG-001 tidak cukup pada 2026-12-05: tersedia 2, diminta 3.' });
    change('Jumlah', '3');
    change('Tanggal', '2026-12-02');
    save();
    expect(await screen.findByText('Stok BRG-001 tidak cukup pada 2026-12-05: tersedia 2, diminta 3.')).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('error lain dari server tampil sebagai alert', async () => {
    const { api } = setup('IN');
    api.failNext('ITEM_INACTIVE', { message: 'Barang BRG-001 nonaktif.' });
    change('Jumlah', '1');
    save();
    expect(await screen.findByRole('alert')).toHaveTextContent('Barang BRG-001 nonaktif.');
  });

  it('stok 0: pilihan Keluar nonaktif', () => {
    setup('IN', makeProduct({ id: 1, stock: 0 }));
    expect(screen.getByRole('option', { name: 'Keluar' })).toBeDisabled();
    expect(screen.getByRole('option', { name: 'Masuk' })).toBeEnabled();
  });

  it('Batal dan tombol Tutup memanggil onClose', () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Batal' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tutup' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
