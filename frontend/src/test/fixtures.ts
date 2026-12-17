import type { Product } from '@/api/types';

/** Barang contoh untuk test komponen; timpa field yang relevan lewat `overrides`. */
export function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 1,
    sku: 'BRG-001',
    name: 'Pulpen Hitam',
    category: 'ATK',
    rack_location: 'R1-A',
    min_stock: 10,
    is_active: true,
    stock: 24,
    is_low_stock: false,
    created_at: '2026-12-01T01:00:00.000Z',
    updated_at: '2026-12-01T01:00:00.000Z',
    ...overrides,
  };
}
