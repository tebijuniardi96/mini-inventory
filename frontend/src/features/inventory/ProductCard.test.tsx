import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { makeProduct } from '@/test/fixtures';
import { ProductCard } from './ProductCard';

describe('ProductCard', () => {
  it('menampilkan nama, SKU, rak, kategori, stok, dan stok minimum', () => {
    render(<ProductCard product={makeProduct({ stock: 1250 })} />);
    expect(screen.getByText('Pulpen Hitam')).toBeInTheDocument();
    expect(screen.getByText('BRG-001 · Rak R1-A')).toBeInTheDocument();
    expect(screen.getByText('ATK')).toBeInTheDocument();
    expect(screen.getByText('1.250')).toBeInTheDocument();
    expect(screen.getByText('Min. 10')).toBeInTheDocument();
  });

  it('tombol Masuk dan Keluar memanggil onTransaction dengan produk dan jenisnya', () => {
    const onTransaction = vi.fn();
    const product = makeProduct();
    render(<ProductCard product={product} onTransaction={onTransaction} />);
    fireEvent.click(screen.getByRole('button', { name: 'Barang masuk Pulpen Hitam' }));
    expect(onTransaction).toHaveBeenLastCalledWith(product, 'IN');
    fireEvent.click(screen.getByRole('button', { name: 'Barang keluar Pulpen Hitam' }));
    expect(onTransaction).toHaveBeenLastCalledWith(product, 'OUT');
  });

  it('stok 0: Keluar nonaktif, Masuk tetap aktif, badge "Habis"', () => {
    const onTransaction = vi.fn();
    render(<ProductCard product={makeProduct({ stock: 0, is_low_stock: true })} onTransaction={onTransaction} />);
    const keluar = screen.getByRole('button', { name: 'Barang keluar Pulpen Hitam' });
    expect(keluar).toBeDisabled();
    fireEvent.click(keluar);
    expect(onTransaction).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Barang masuk Pulpen Hitam' })).toBeEnabled();
    expect(screen.getByText('Habis')).toBeInTheDocument();
    expect(screen.queryByText('Stok menipis')).not.toBeInTheDocument();
  });

  it('barang nonaktif: kedua tombol nonaktif (kontrak menolak transaksi)', () => {
    render(<ProductCard product={makeProduct({ is_active: false })} onTransaction={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Barang masuk Pulpen Hitam' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Barang keluar Pulpen Hitam' })).toBeDisabled();
  });

  it('tanpa onTransaction tidak ada tombol', () => {
    render(<ProductCard product={makeProduct()} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('menampilkan badge stok menipis dan nonaktif', () => {
    const { rerender } = render(<ProductCard product={makeProduct({ stock: 8, is_low_stock: true })} />);
    expect(screen.getByText('Stok menipis')).toBeInTheDocument();
    rerender(<ProductCard product={makeProduct({ is_active: false })} />);
    expect(screen.getByText('Nonaktif')).toBeInTheDocument();
  });

  it('tidak menampilkan Min. jika stok minimum 0 (tidak dipantau)', () => {
    render(<ProductCard product={makeProduct({ min_stock: 0, rack_location: null })} />);
    expect(screen.queryByText(/^Min\./)).not.toBeInTheDocument();
    expect(screen.getByText('BRG-001')).toBeInTheDocument();
  });
});
