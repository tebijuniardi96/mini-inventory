import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createMockApi, DEFAULT_SEED, type MockItemRow, type MockSeed } from '@/api/mock';
import { DashboardPage } from './DashboardPage';

// DEFAULT_SEED mock: 4 barang aktif; menipis: BRG-001 (stok 8, min 10) dan BRG-003 (stok 4, min 5); 9 transaksi.
const mock = (seed?: MockSeed) => createMockApi({ delayMs: 0, seed });
const tile = (label: string) => screen.getByRole('group', { name: label });
const bodyRows = (table: HTMLElement) => within(table).getAllByRole('row').slice(1);

const item = (over: Partial<MockItemRow>): MockItemRow => ({
  id: 1,
  sku: 'X-1',
  name: 'Barang X',
  category: null,
  rack_location: 'R1',
  min_stock: 0,
  is_active: true,
  created_at: '',
  updated_at: '',
  ...over,
});

describe('DashboardPage', () => {
  it('stat tile: barang aktif dan stok menipis dengan catatan', async () => {
    render(<DashboardPage api={mock()} />);
    expect(screen.getByRole('status', { name: 'Memuat dashboard' })).toBeInTheDocument();
    // Tabel sudah tampil (skeleton) selama loading, jadi tunggu angkanya sendiri.
    expect(await within(tile('Barang aktif')).findByText('4')).toBeInTheDocument();
    expect(within(tile('Stok menipis')).getByText('2')).toBeInTheDocument();
    expect(within(tile('Stok menipis')).getByText('2 barang perlu restok')).toBeInTheDocument();
  });

  it('daftar perlu restok, stok terendah dulu', async () => {
    render(<DashboardPage api={mock()} />);
    const table = await screen.findByRole('table', { name: 'Barang perlu restok' });
    await vi.waitFor(() => expect(bodyRows(table)).toHaveLength(2));
    const [first, second] = bodyRows(table);
    expect(within(first!).getByText('Kertas HVS A4 70gr')).toBeInTheDocument();
    expect(within(first!).getByText('4')).toBeInTheDocument();
    expect(within(second!).getByText('Pulpen Hitam')).toBeInTheDocument();
  });

  it('10 transaksi terakhir dicatat, terbaru dulu', async () => {
    render(<DashboardPage api={mock()} />);
    const table = await screen.findByRole('table', { name: 'Transaksi terakhir' });
    await vi.waitFor(() => expect(bodyRows(table)).toHaveLength(9));
    expect(within(bodyRows(table)[0]!).getByText('12 Des 2026')).toBeInTheDocument();
  });

  it('stok habis ditandai dengan ikon dan teks, bukan warna saja', async () => {
    const seed: MockSeed = { items: [item({ min_stock: 3 })], transactions: [] };
    render(<DashboardPage api={mock(seed)} />);
    const table = await screen.findByRole('table', { name: 'Barang perlu restok' });
    expect(await within(table).findByText('Habis')).toBeInTheDocument();
  });

  it('semua aman dan belum ada transaksi', async () => {
    const seed: MockSeed = { items: [item({ min_stock: 0 })], transactions: [] };
    render(<DashboardPage api={mock(seed)} />);
    expect(await screen.findByText('Semua stok aman')).toBeInTheDocument();
    expect(screen.getByText('Tidak ada barang dengan stok menipis.')).toBeInTheDocument();
    expect(screen.getByText('Belum ada transaksi.')).toBeInTheDocument();
    expect(within(tile('Stok menipis')).getByText('0')).toBeInTheDocument();
  });

  it('error dan Coba lagi', async () => {
    const api = mock();
    api.failNext('VALIDATION_ERROR', { message: 'Server sedang bermasalah.' });
    render(<DashboardPage api={api} />);
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('Server sedang bermasalah.')).toBeInTheDocument();
    fireEvent.click(within(alert).getByRole('button', { name: 'Coba lagi' }));
    expect(await screen.findByRole('table', { name: 'Transaksi terakhir' })).toBeInTheDocument();
  });

  it('tautan ke Inventaris dan Riwayat', async () => {
    const onNavigate = vi.fn();
    render(<DashboardPage api={mock({ ...DEFAULT_SEED })} onNavigate={onNavigate} />);
    await screen.findByRole('table', { name: 'Transaksi terakhir' });
    fireEvent.click(screen.getByRole('button', { name: 'Lihat semua' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ke inventaris' }));
    expect(onNavigate.mock.calls).toEqual([['transactions'], ['inventory']]);
  });
});
