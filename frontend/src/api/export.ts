import { buildUrl } from './client';
import type { CsvDelimiter, ItemListQuery, TransactionListQuery } from './types';

/**
 * URL unduhan CSV (docs/api-contract.md §3.5). Unduhan memakai tautan biasa: cookie sesi ikut
 * terkirim, dan browser menyimpan file sesuai Content-Disposition dari server.
 */
export function itemsExportUrl(query: ItemListQuery = {}, delimiter?: CsvDelimiter): string {
  return buildUrl('/items/export.csv', { ...query, delimiter });
}

export function transactionsExportUrl(
  { page: _page, page_size: _pageSize, type, ...query }: TransactionListQuery = {},
  delimiter?: CsvDelimiter,
): string {
  return buildUrl('/transactions/export.csv', {
    ...query,
    type: Array.isArray(type) ? type.join(',') : type,
    delimiter,
  });
}
