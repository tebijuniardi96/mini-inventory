import { httpApi } from './http';
import { createMockApi, MOCK_CREDENTIALS } from './mock';
import type { InventoryApi } from './types';

/**
 * Sumber data aplikasi, dipilih lewat VITE_API di .env root:
 * - `http` (default): backend sungguhan lewat proxy /api.
 * - `mock`: data contoh di memori browser, tanpa backend (untuk mencoba tampilan).
 */
export const apiMode: 'mock' | 'http' = import.meta.env.VITE_API === 'mock' ? 'mock' : 'http';

export const defaultApi: InventoryApi = apiMode === 'http' ? httpApi : createMockApi({ loggedIn: false });

/** Petunjuk login di layar, hanya untuk mode mock. */
export const loginHint: string | undefined =
  apiMode === 'mock' ? `Mode data contoh: masuk dengan ${MOCK_CREDENTIALS.username} / ${MOCK_CREDENTIALS.password}.` : undefined;
