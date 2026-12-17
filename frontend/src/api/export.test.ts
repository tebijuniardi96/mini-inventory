import { describe, expect, it } from 'vitest';
import { itemsExportUrl, transactionsExportUrl } from './export';

describe('URL ekspor CSV', () => {
  it('stok: tanpa query, dengan filter, dan pemisah koma', () => {
    expect(itemsExportUrl()).toBe('/api/items/export.csv');
    expect(itemsExportUrl({ low_stock: true, sort: '-stock' }, 'comma')).toBe('/api/items/export.csv?low_stock=true&sort=-stock&delimiter=comma');
  });

  it('transaksi: type digabung koma, page/page_size dibuang', () => {
    const url = new URL(transactionsExportUrl({ type: ['IN', 'OUT'], from: '2026-12-01', page: 3, page_size: 20 }), 'http://x');
    expect(url.pathname).toBe('/api/transactions/export.csv');
    expect(Object.fromEntries(url.searchParams)).toEqual({ type: 'IN,OUT', from: '2026-12-01' });
    expect(transactionsExportUrl({ item_id: 2 })).toBe('/api/transactions/export.csv?item_id=2');
  });
});
