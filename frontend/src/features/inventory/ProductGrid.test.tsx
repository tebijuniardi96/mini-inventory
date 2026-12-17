import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { makeProduct } from '@/test/fixtures';
import { ProductGrid } from './ProductGrid';

const products = [makeProduct(), makeProduct({ id: 2, sku: 'BRG-002', name: 'Buku Tulis', stock: 0 })];

describe('ProductGrid', () => {
  it('state loading: kerangka kartu dengan status yang terbaca screen reader', () => {
    render(<ProductGrid loading skeletonCount={3} products={products} />);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(within(status).getByText('Memuat barang…')).toBeInTheDocument();
    expect(screen.queryByText('Pulpen Hitam')).not.toBeInTheDocument();
  });

  it('state error: pesan dan tombol Coba lagi', () => {
    const onRetry = vi.fn();
    render(<ProductGrid error="Tidak dapat terhubung ke server." onRetry={onRetry} />);
    const alert = screen.getByRole('alert');
    expect(within(alert).getByText('Tidak dapat terhubung ke server.')).toBeInTheDocument();
    fireEvent.click(within(alert).getByRole('button', { name: 'Coba lagi' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('state error tanpa onRetry tidak menampilkan tombol', () => {
    render(<ProductGrid error="Gagal" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('state kosong dengan pesan default dan pesan khusus', () => {
    const { rerender } = render(<ProductGrid products={[]} />);
    expect(screen.getByText('Belum ada barang.')).toBeInTheDocument();
    rerender(<ProductGrid products={[]} emptyMessage="Tidak ada barang yang cocok." />);
    expect(screen.getByText('Tidak ada barang yang cocok.')).toBeInTheDocument();
  });

  it('menampilkan satu kartu per barang dan meneruskan onTransaction', () => {
    const onTransaction = vi.fn();
    render(<ProductGrid products={products} onTransaction={onTransaction} />);
    expect(within(screen.getByRole('list', { name: 'Daftar barang' })).getAllByRole('listitem')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Barang keluar Pulpen Hitam' }));
    expect(onTransaction).toHaveBeenCalledWith(products[0], 'OUT');
    expect(screen.getByRole('button', { name: 'Barang keluar Buku Tulis' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Barang masuk Buku Tulis' })).toBeEnabled();
  });
});
