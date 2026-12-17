import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createMockApi, DEFAULT_SEED, type MockSeed } from '@/api/mock';
import { formatDate, formatDelta, TransactionsPage } from './TransactionsPage';

// DEFAULT_SEED mock: 9 transaksi; BRG-002 punya 3; hanya 1 transaksi IN; BRG-005 nonaktif.
const mock = (seed?: MockSeed) => createMockApi({ delayMs: 0, seed });

const table = () => screen.getByRole('table', { name: 'Riwayat transaksi' });
const dataRows = () => within(table()).queryAllByRole('row').slice(1);
const expectRows = (n: number) => waitFor(() => expect(dataRows()).toHaveLength(n));

describe('formatDate / formatDelta', () => {
  it('format tanggal Indonesia tanpa geser zona waktu, dan jumlah bertanda', () => {
    expect(formatDate('2026-12-01')).toBe('1 Des 2026');
    expect(formatDelta(12)).toBe('+12');
    expect(formatDelta(-1200)).toBe('-1.200');
  });
});

describe('TransactionsPage', () => {
  it('memuat riwayat (terbaru dulu) dengan tanggal, barang, jenis, jumlah bertanda, dan keterangan', async () => {
    render(<TransactionsPage api={mock()} />);
    await expectRows(9);
    const first = within(dataRows()[0]!);
    expect(first.getByText('12 Des 2026')).toBeInTheDocument();
    expect(first.getByText('Buku Tulis 38 Lembar')).toBeInTheDocument();
    expect(first.getByText('BRG-002')).toBeInTheDocument();
    expect(first.getByText('Keluar')).toBeInTheDocument();
    expect(first.getByText('-12')).toBeInTheDocument();
    expect(first.getByText('Terjual')).toBeInTheDocument();
    expect(screen.getByText('Halaman 1 dari 1 · 9 transaksi')).toBeInTheDocument();
  });

  it('filter jenis, lalu Hapus filter', async () => {
    render(<TransactionsPage api={mock()} />);
    await expectRows(9);
    fireEvent.change(screen.getByLabelText('Jenis'), { target: { value: 'IN' } });
    await expectRows(1);
    expect(within(dataRows()[0]!).getByText('Masuk')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hapus filter' }));
    await expectRows(9);
    expect(screen.queryByRole('button', { name: 'Hapus filter' })).not.toBeInTheDocument();
  });

  it('filter barang memuat semua barang termasuk yang nonaktif', async () => {
    render(<TransactionsPage api={mock()} />);
    const select = screen.getByLabelText('Barang');
    expect(await within(select).findByRole('option', { name: 'BRG-005 — Tinta Printer Hitam (nonaktif)' })).toBeInTheDocument();
    fireEvent.change(select, { target: { value: '2' } });
    await expectRows(3);
    expect(dataRows().every((r) => within(r).queryByText('BRG-002'))).toBe(true);
  });

  it('filter rentang tanggal (inklusif)', async () => {
    render(<TransactionsPage api={mock()} />);
    await expectRows(9);
    fireEvent.change(screen.getByLabelText('Dari tanggal'), { target: { value: '2026-12-05' } });
    fireEvent.change(screen.getByLabelText('Sampai tanggal'), { target: { value: '2026-12-10' } });
    await expectRows(3);
  });

  it('tanggal awal setelah tanggal akhir ditolak tanpa request', async () => {
    const api = mock();
    const spy = vi.spyOn(api, 'listTransactions');
    render(<TransactionsPage api={api} canExport />);
    await expectRows(9);
    const calls = spy.mock.calls.length;
    fireEvent.change(screen.getByLabelText('Dari tanggal'), { target: { value: '2026-12-10' } });
    fireEvent.change(screen.getByLabelText('Sampai tanggal'), { target: { value: '2026-12-01' } });
    expect(await screen.findByText('Tanggal awal tidak boleh setelah tanggal akhir.')).toBeInTheDocument();
    expect(screen.getByLabelText('Sampai tanggal')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'Unduh CSV riwayat transaksi' })).toBeDisabled();
    // Hanya permintaan untuk "Dari tanggal" (rentang masih valid saat itu).
    expect(spy.mock.calls.length).toBe(calls + 1);
  });

  it('pagination 20 per halaman', async () => {
    const seed: MockSeed = {
      items: DEFAULT_SEED.items,
      transactions: Array.from({ length: 45 }, (_, i) => ({
        id: i + 1,
        item_id: 1,
        type: 'IN' as const,
        qty_delta: 1,
        trx_date: '2026-12-01',
        note: `Masuk ${i + 1}`,
        created_at: '2026-12-01T03:00:00.000Z',
      })),
    };
    render(<TransactionsPage api={mock(seed)} />);
    await expectRows(20);
    expect(screen.getByText('Halaman 1 dari 3 · 45 transaksi')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sebelumnya' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Berikutnya' }));
    expect(await screen.findByText('Halaman 2 dari 3 · 45 transaksi')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Berikutnya' }));
    expect(await screen.findByText('Halaman 3 dari 3 · 45 transaksi')).toBeInTheDocument();
    await expectRows(5);
    expect(screen.getByRole('button', { name: 'Berikutnya' })).toBeDisabled();

    // Mengubah filter kembali ke halaman 1.
    fireEvent.change(screen.getByLabelText('Jenis'), { target: { value: 'IN' } });
    expect(await screen.findByText('Halaman 1 dari 3 · 45 transaksi')).toBeInTheDocument();
  });

  it('state kosong', async () => {
    render(<TransactionsPage api={mock()} />);
    await expectRows(9);
    fireEvent.change(screen.getByLabelText('Dari tanggal'), { target: { value: '2026-12-15' } });
    expect(await screen.findByText('Tidak ada transaksi yang cocok.')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Halaman riwayat' })).not.toBeInTheDocument();
  });

  it('state error dan Coba lagi', async () => {
    const api = mock();
    api.failNext('VALIDATION_ERROR', { message: 'Server sedang bermasalah.' });
    render(<TransactionsPage api={api} />);
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('Server sedang bermasalah.')).toBeInTheDocument();
    fireEvent.click(within(alert).getByRole('button', { name: 'Coba lagi' }));
    await expectRows(9);
  });

  it('tautan unduh CSV mengikuti filter (tanpa pagination)', async () => {
    render(<TransactionsPage api={mock()} canExport />);
    await expectRows(9);
    const link = () => screen.getByRole('link', { name: 'Unduh CSV riwayat transaksi' });
    expect(link()).toHaveAttribute('href', '/api/transactions/export.csv');
    fireEvent.change(screen.getByLabelText('Jenis'), { target: { value: 'OUT' } });
    fireEvent.change(screen.getByLabelText('Dari tanggal'), { target: { value: '2026-12-05' } });
    const url = new URL(link().getAttribute('href')!, 'http://x');
    expect(url.pathname).toBe('/api/transactions/export.csv');
    expect(Object.fromEntries(url.searchParams)).toEqual({ type: 'OUT', from: '2026-12-05' });
    expect(link()).toHaveAttribute('download');
  });

  it('di mode data contoh tombol unduh nonaktif', async () => {
    render(<TransactionsPage api={mock()} />);
    await expectRows(9);
    expect(screen.getByRole('button', { name: 'Unduh CSV riwayat transaksi' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: /Unduh CSV/ })).not.toBeInTheDocument();
  });
});
