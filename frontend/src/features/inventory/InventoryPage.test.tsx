import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createMockApi } from '@/api/mock';
import { InventoryPage } from './InventoryPage';

const TODAY = '2026-12-17';
const setup = () => {
  const api = createMockApi({ delayMs: 0, today: () => TODAY });
  render(<InventoryPage api={api} />);
  return api;
};

/** Isi form "Tambah barang". Field yang tidak diberikan dibiarkan kosong. */
function fillForm(values: Partial<Record<'SKU' | 'Nama barang' | 'Kategori' | 'Lokasi rak' | 'Stok awal' | 'Stok minimum', string>>) {
  for (const [label, value] of Object.entries(values)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
}

const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Simpan barang' }));

/** Kartu barang (item di daftar) yang berisi nama tertentu. */
async function findCard(name: string) {
  const list = await screen.findByRole('list', { name: 'Daftar barang' });
  const heading = await within(list).findByText(name);
  return heading.closest('li')!;
}

describe('InventoryPage', () => {
  it('memuat daftar barang dari API secara async', async () => {
    setup();
    expect(screen.getByRole('status', { name: /memuat barang/i })).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'Daftar barang' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(4); // barang aktif saja
    expect(await screen.findByRole('button', { name: 'Barang keluar Pulpen Hitam' })).toBeEnabled();
  });

  it('menambah barang lengkap dengan kategori, lokasi rak, stok awal, dan stok minimum', async () => {
    const api = setup();
    await screen.findByRole('list', { name: 'Daftar barang' });

    fillForm({
      SKU: 'BRG-100',
      'Nama barang': 'Spidol Papan Tulis',
      Kategori: 'ATK',
      'Lokasi rak': 'R4-A',
      'Stok awal': '12',
      'Stok minimum': '5',
    });
    submit();

    expect(await screen.findByRole('status', { name: 'Pesan berhasil' })).toHaveTextContent(
      'Barang Spidol Papan Tulis ditambahkan dengan stok awal 12.',
    );

    const card = await findCard('Spidol Papan Tulis');
    expect(within(card).getByText('BRG-100 · Rak R4-A')).toBeInTheDocument();
    expect(within(card).getByText('ATK')).toBeInTheDocument();
    expect(within(card).getByText('12')).toBeInTheDocument();
    expect(within(card).getByText('Min. 5')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Barang keluar Spidol Papan Tulis' })).toBeEnabled();

    // Sesuai kontrak: barang dibuat dengan stok 0, stok awal dicatat sebagai ADJUST "Stok awal".
    const { data } = await api.listTransactions({ sort: '-created_at', page_size: 1 });
    expect(data[0]).toMatchObject({ type: 'ADJUST', qty_delta: 12, note: 'Stok awal', item: { sku: 'BRG-100' } });

    // Form dikosongkan setelah berhasil.
    expect(screen.getByLabelText('SKU')).toHaveValue('');
  });

  it('stok awal kosong berarti 0: tidak ada transaksi dan tombol Keluar nonaktif', async () => {
    const api = setup();
    await screen.findByRole('list', { name: 'Daftar barang' });
    const before = (await api.listTransactions()).meta.total;

    fillForm({ SKU: 'BRG-101', 'Nama barang': 'Penghapus' });
    submit();

    const card = await findCard('Penghapus');
    expect(within(card).getByText('0')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Barang keluar Penghapus' })).toBeDisabled();
    expect((await api.listTransactions()).meta.total).toBe(before);
  });

  it('menampilkan error 409 di field SKU jika SKU sudah dipakai', async () => {
    setup();
    await screen.findByRole('list', { name: 'Daftar barang' });

    fillForm({ SKU: 'brg-001', 'Nama barang': 'Duplikat' });
    submit();

    expect(await screen.findByText('SKU brg-001 sudah dipakai barang lain.')).toBeInTheDocument();
    expect(screen.getByLabelText('SKU')).toHaveAttribute('aria-invalid', 'true');
    // Isian tidak hilang supaya bisa diperbaiki.
    expect(screen.getByLabelText('Nama barang')).toHaveValue('Duplikat');
  });

  it('menampilkan error 422 per field dari API', async () => {
    setup();
    await screen.findByRole('list', { name: 'Daftar barang' });

    fillForm({ SKU: 'BRG-102', 'Stok minimum': '1.5' });
    submit();

    expect(await screen.findByText('Nama barang wajib diisi.')).toBeInTheDocument();
    expect(screen.getByText('Stok minimum harus bilangan bulat 0–1.000.000.')).toBeInTheDocument();
    expect(screen.getByLabelText('Nama barang')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('status', { name: 'Pesan berhasil' })).not.toBeInTheDocument();
  });

  it('menolak stok awal yang tidak valid sebelum mengirim ke API', async () => {
    const api = setup();
    const createItem = vi.spyOn(api, 'createItem');
    await screen.findByRole('list', { name: 'Daftar barang' });

    fillForm({ SKU: 'BRG-103', 'Nama barang': 'Lem', 'Stok awal': '-3' });
    submit();

    expect(await screen.findByText('Stok awal harus bilangan bulat 0 atau lebih.')).toBeInTheDocument();
    expect(createItem).not.toHaveBeenCalled();
  });

  it('menampilkan error muat data dan bisa mencoba lagi', async () => {
    const api = createMockApi({ delayMs: 0, today: () => TODAY });
    api.failNext('VALIDATION_ERROR', { message: 'Server sedang bermasalah.' });
    render(<InventoryPage api={api} />);

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('Server sedang bermasalah.')).toBeInTheDocument();
    fireEvent.click(within(alert).getByRole('button', { name: 'Coba lagi' }));

    expect(await screen.findByRole('list', { name: 'Daftar barang' })).toBeInTheDocument();
  });

  it('barang keluar dari kartu: dialog, simpan, stok kartu langsung diperbarui', async () => {
    const api = createMockApi({ delayMs: 0, today: () => TODAY });
    render(<InventoryPage api={api} today={() => TODAY} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Barang keluar Buku Tulis 38 Lembar' }));

    const dialog = await screen.findByRole('dialog', { name: 'Catat transaksi — Buku Tulis 38 Lembar' });
    fireEvent.change(within(dialog).getByLabelText('Jumlah'), { target: { value: '30' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Simpan' }));

    expect(await screen.findByRole('status', { name: 'Pesan transaksi' })).toHaveTextContent(
      'Barang keluar 30 Buku Tulis 38 Lembar dicatat. Stok sekarang 8.',
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const card = await findCard('Buku Tulis 38 Lembar');
    expect(within(card).getByText('8')).toBeInTheDocument();
    expect(within(card).getByText('Stok menipis')).toBeInTheDocument(); // 8 ≤ min 20
  });

  it('barang masuk untuk barang stok 0 lewat tombol Masuk', async () => {
    const api = createMockApi({ delayMs: 0, today: () => TODAY });
    render(<InventoryPage api={api} today={() => TODAY} />);
    await screen.findByRole('list', { name: 'Daftar barang' });
    fillForm({ SKU: 'BRG-101', 'Nama barang': 'Penghapus' });
    submit();
    const card = await findCard('Penghapus');
    expect(within(card).getByRole('button', { name: 'Barang keluar Penghapus' })).toBeDisabled();

    fireEvent.click(within(card).getByRole('button', { name: 'Barang masuk Penghapus' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Jenis')).toHaveValue('IN');
    fireEvent.change(within(dialog).getByLabelText('Jumlah'), { target: { value: '12' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Simpan' }));

    expect(await screen.findByRole('status', { name: 'Pesan transaksi' })).toHaveTextContent('Barang masuk 12 Penghapus dicatat. Stok sekarang 12.');
    expect(within(await findCard('Penghapus')).getByRole('button', { name: 'Barang keluar Penghapus' })).toBeEnabled();
  });

  it('Batal menutup dialog tanpa mencatat apa pun', async () => {
    const api = createMockApi({ delayMs: 0, today: () => TODAY });
    const spy = vi.spyOn(api, 'createTransaction');
    render(<InventoryPage api={api} today={() => TODAY} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Barang masuk Pulpen Hitam' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Batal' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(spy).not.toHaveBeenCalled();
  });

  it('tombol unduh CSV stok: tautan jika ada backend, nonaktif di mode data contoh', async () => {
    const api = createMockApi({ delayMs: 0, today: () => TODAY });
    const { unmount } = render(<InventoryPage api={api} canExport />);
    expect(await screen.findByRole('link', { name: 'Unduh CSV stok' })).toHaveAttribute('href', '/api/items/export.csv');
    unmount();

    setup();
    expect(await screen.findByRole('button', { name: 'Unduh CSV stok' })).toBeDisabled();
  });

  it('memberi saran kategori dan lokasi rak dari data yang ada', async () => {
    setup();
    await screen.findByRole('list', { name: 'Daftar barang' });
    const categoryList = document.getElementById(screen.getByLabelText('Kategori').getAttribute('list')!);
    await vi.waitFor(() => expect(categoryList?.querySelectorAll('option')).toHaveLength(3));
    const values = [...categoryList!.querySelectorAll('option')].map((o) => o.value);
    expect(values).toEqual(['ATK', 'Kertas', 'Printer']);
  });
});
