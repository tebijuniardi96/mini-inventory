import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './client';
import { createMockApi, MOCK_CREDENTIALS, type MockSeed } from './mock';

const TODAY = '2026-12-17';
const api = () => createMockApi({ delayMs: 0, today: () => TODAY });

/** Tangkap error async sebagai nilai agar mudah diperiksa. */
async function errorOf(promise: Promise<unknown>): Promise<ApiError> {
  const err = await promise.then(
    () => {
      throw new Error('Seharusnya gagal');
    },
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(ApiError);
  return err as ApiError;
}

afterEach(() => vi.useRealTimers());

describe('mock: sifat async', () => {
  it('mengembalikan Promise yang baru selesai setelah jeda', async () => {
    vi.useFakeTimers();
    const mock = createMockApi({ delayMs: 300 });
    const spy = vi.fn();
    mock.listItems().then(spy);
    await vi.advanceTimersByTimeAsync(299);
    expect(spy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(spy).toHaveBeenCalledOnce();
  });

  it('mengembalikan salinan, sehingga mengubah hasil tidak mengubah data mock', async () => {
    const mock = api();
    const first = await mock.getItem(1);
    first.name = 'Diubah di UI';
    expect((await mock.getItem(1)).name).toBe('Pulpen Hitam');
  });
});

describe('mock: barang', () => {
  it('menghitung stok dan stok menipis sesuai aturan kontrak', async () => {
    const { data } = await api().listItems({ status: 'all' });
    const bySku = Object.fromEntries(data.map((i) => [i.sku, i]));
    expect(bySku['BRG-001']).toMatchObject({ stock: 8, is_low_stock: true });
    expect(bySku['BRG-002']).toMatchObject({ stock: 38, is_low_stock: false });
    // min_stock 0 = tidak dipantau
    expect(bySku['BRG-004']).toMatchObject({ min_stock: 0, is_low_stock: false });
    // barang nonaktif tidak pernah ditandai menipis
    expect(bySku['BRG-005']).toMatchObject({ is_active: false, stock: 3, min_stock: 2, is_low_stock: false });
  });

  it('memfilter dan mengurutkan daftar barang', async () => {
    const mock = api();
    expect((await mock.listItems()).data.map((i) => i.sku)).toEqual(['BRG-001', 'BRG-002', 'BRG-003', 'BRG-004']);
    expect((await mock.listItems({ q: 'kertas' })).data.map((i) => i.sku)).toEqual(['BRG-003']);
    expect((await mock.listItems({ low_stock: true, sort: '-stock' })).data.map((i) => i.sku)).toEqual(['BRG-001', 'BRG-003']);
    expect((await mock.listItems({ status: 'inactive' })).data.map((i) => i.sku)).toEqual(['BRG-005']);
  });

  it('409 SKU_ALREADY_EXISTS untuk SKU duplikat, tanpa membedakan huruf besar-kecil', async () => {
    const err = await errorOf(api().createItem({ sku: 'brg-001', name: 'Duplikat' }));
    expect(err).toMatchObject({ status: 409, code: 'SKU_ALREADY_EXISTS' });
  });

  it('409 juga saat PATCH memakai SKU barang lain, tetapi SKU sendiri boleh', async () => {
    const mock = api();
    expect((await errorOf(mock.updateItem(2, { sku: 'BRG-001' }))).status).toBe(409);
    await expect(mock.updateItem(1, { sku: 'brg-001' })).resolves.toMatchObject({ sku: 'brg-001' });
  });

  it('422 VALIDATION_ERROR dengan detail per field', async () => {
    const err = await errorOf(api().createItem({ sku: '  ', name: '', min_stock: 1.5 }));
    expect(err).toMatchObject({ status: 422, code: 'VALIDATION_ERROR' });
    expect((err.details as { field: string }[]).map((d) => d.field)).toEqual(['sku', 'name', 'min_stock']);
  });

  it('membuat barang baru dengan stok 0 dan teks yang sudah di-trim', async () => {
    const mock = api();
    const item = await mock.createItem({ sku: ' BRG-100 ', name: ' Spidol ', category: '  ' });
    expect(item).toMatchObject({ sku: 'BRG-100', name: 'Spidol', category: null, stock: 0, is_active: true, is_low_stock: false });
    expect((await mock.getItemSuggestions()).categories).toEqual(['ATK', 'Kertas', 'Printer']);
  });

  it('404 NOT_FOUND untuk barang yang tidak ada', async () => {
    expect(await errorOf(api().getItem(999))).toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });
});

describe('mock: transaksi', () => {
  it('mencatat barang keluar dan mengembalikan stok terbaru', async () => {
    const res = await api().createTransaction({ item_id: 1, type: 'OUT', quantity: 3, note: 'Terjual' });
    expect(res.transaction).toMatchObject({ type: 'OUT', quantity: 3, qty_delta: -3, trx_date: TODAY, item: { sku: 'BRG-001' } });
    expect(res.item.stock).toBe(5);
  });

  it('422 INSUFFICIENT_STOCK jika melebihi stok', async () => {
    const err = await errorOf(api().createTransaction({ item_id: 1, type: 'OUT', quantity: 9 }));
    expect(err).toMatchObject({
      status: 422,
      code: 'INSUFFICIENT_STOCK',
      message: `Stok BRG-001 tidak cukup pada ${TODAY}: tersedia 8, diminta 9.`,
      details: { item_id: 1, requested: 9, shortfall_date: TODAY, available_on_date: 8 },
    });
  });

  it('422 INSUFFICIENT_STOCK untuk transaksi mundur yang membuat saldo lampau minus (contoh ERD)', async () => {
    const seed: MockSeed = {
      items: [{ id: 1, sku: 'X', name: 'X', category: null, rack_location: null, min_stock: 0, is_active: true, created_at: '', updated_at: '' }],
      transactions: [{ id: 1, item_id: 1, type: 'IN', qty_delta: 5, trx_date: '2026-12-10', note: null, created_at: '' }],
    };
    const mock = createMockApi({ delayMs: 0, today: () => TODAY, seed });
    const err = await errorOf(mock.createTransaction({ item_id: 1, type: 'OUT', quantity: 3, trx_date: '2026-12-05' }));
    expect(err.details).toMatchObject({ shortfall_date: '2026-12-05', available_on_date: 0 });
    // total akhir cukup → di tanggal 10 boleh
    await expect(mock.createTransaction({ item_id: 1, type: 'OUT', quantity: 3, trx_date: '2026-12-10' })).resolves.toBeDefined();
  });

  it('422 ITEM_INACTIVE untuk barang nonaktif', async () => {
    const err = await errorOf(api().createTransaction({ item_id: 5, type: 'IN', quantity: 1 }));
    expect(err).toMatchObject({ status: 422, code: 'ITEM_INACTIVE' });
  });

  it('422 VALIDATION_ERROR: ADJUST tanpa alasan, jumlah salah, tanggal masa depan', async () => {
    const mock = api();
    const fields = async (p: Promise<unknown>) => ((await errorOf(p)).details as { field: string }[]).map((d) => d.field);
    expect(await fields(mock.createTransaction({ item_id: 1, type: 'ADJUST', quantity: 2, note: '  ' }))).toEqual(['note']);
    expect(await fields(mock.createTransaction({ item_id: 1, type: 'IN', quantity: -1 }))).toEqual(['quantity']);
    expect(await fields(mock.createTransaction({ item_id: 1, type: 'IN', quantity: 1, trx_date: '2026-12-18' }))).toEqual(['trx_date']);
    expect(await fields(mock.createTransaction({ item_id: 1, type: 'IN', quantity: 1, trx_date: '2026-02-30' }))).toEqual(['trx_date']);
  });

  it('ADJUST bertanda boleh minus selama stok cukup', async () => {
    const res = await api().createTransaction({ item_id: 1, type: 'ADJUST', quantity: -2, note: 'Hasil opname' });
    expect(res.transaction).toMatchObject({ qty_delta: -2, quantity: 2 });
    expect(res.item.stock).toBe(6);
  });

  it('memfilter, mengurutkan, dan memaginasi riwayat', async () => {
    const mock = api();
    const page1 = await mock.listTransactions({ page_size: 4 });
    expect(page1.meta).toEqual({ page: 1, page_size: 4, total: 9 });
    expect(page1.data.map((t) => t.trx_date)).toEqual(['2026-12-12', '2026-12-10', '2026-12-08', '2026-12-05']);
    const filtered = await mock.listTransactions({ item_id: 2, type: ['IN', 'OUT'], sort: 'trx_date' });
    expect(filtered.data.map((t) => t.type)).toEqual(['IN', 'OUT']);
    expect((await errorOf(mock.listTransactions({ from: '2026-12-10', to: '2026-12-01' }))).code).toBe('VALIDATION_ERROR');
  });

  it('dashboard menghitung barang aktif dan menipis', async () => {
    const mock = api();
    const dash = await mock.getDashboard();
    expect(dash).toMatchObject({ active_items: 4, low_stock_items: 2 });
    expect(dash.recent_transactions).toHaveLength(9);
    const res = await mock.createTransaction({ item_id: 2, type: 'IN', quantity: 1 });
    expect((await mock.getDashboard()).recent_transactions[0]!.id).toBe(res.transaction.id);
  });
});

describe('mock: simulasi error', () => {
  it('failNext memaksa 409 sekali saja, lalu panggilan berikutnya normal', async () => {
    const mock = api();
    mock.failNext('SKU_ALREADY_EXISTS');
    expect(await errorOf(mock.listItems())).toMatchObject({ status: 409, code: 'SKU_ALREADY_EXISTS' });
    await expect(mock.listItems()).resolves.toBeDefined();
  });

  it.each([
    ['VALIDATION_ERROR', 422],
    ['INSUFFICIENT_STOCK', 422],
    ['ITEM_INACTIVE', 422],
  ] as const)('failNext(%s) → %i', async (code, status) => {
    const mock = api();
    mock.failNext(code);
    expect(await errorOf(mock.getDashboard())).toMatchObject({ status, code });
  });

  it('failNext bisa mengganti pesan dan detail', async () => {
    const mock = api();
    mock.failNext('VALIDATION_ERROR', { message: 'Pesan khusus', details: [{ field: 'sku', message: 'x' }] });
    expect(await errorOf(mock.createItem({ sku: 'A', name: 'B' }))).toMatchObject({
      message: 'Pesan khusus',
      details: [{ field: 'sku', message: 'x' }],
    });
  });

  it('reset mengembalikan data seed', async () => {
    const mock = api();
    await mock.createItem({ sku: 'BRG-100', name: 'Baru' });
    mock.reset();
    expect(await errorOf(mock.getItem(6))).toMatchObject({ status: 404 });
  });
});

describe('mock: autentikasi', () => {
  it('401 UNAUTHENTICATED setelah logout, lalu bisa login lagi', async () => {
    const mock = api();
    await mock.logout();
    expect(await errorOf(mock.listItems())).toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
    expect(await errorOf(mock.login({ username: 'admin', password: 'salah' }))).toMatchObject({ code: 'INVALID_CREDENTIALS' });
    await expect(mock.login(MOCK_CREDENTIALS)).resolves.toEqual({ user: { id: 1, username: 'admin' } });
    await expect(mock.me()).resolves.toEqual({ user: { id: 1, username: 'admin' } });
  });
});
