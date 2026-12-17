/**
 * Implementasi InventoryApi lewat HTTP ke backend (docs/api-contract.md).
 * Catatan: backend baru punya /auth dan POST /transactions; endpoint lain membalas 404 sampai dibuat.
 */
import { api, type Query } from './client';
import type { InventoryApi, TransactionListQuery } from './types';

function transactionQuery({ type, ...rest }: TransactionListQuery = {}): Query {
  return { ...rest, type: Array.isArray(type) ? type.join(',') : type };
}

export const httpApi: InventoryApi = {
  login: (input) => api.post('/auth/login', input),
  logout: () => api.post<void>('/auth/logout'),
  me: () => api.get('/auth/me'),

  getDashboard: () => api.get('/dashboard'),

  listItems: (query = {}) => api.get('/items', { ...query }),
  getItemSuggestions: () => api.get('/items/suggestions'),
  getItem: (id) => api.get(`/items/${id}`),
  createItem: (input) => api.post('/items', input),
  updateItem: (id, input) => api.patch(`/items/${id}`, input),

  listTransactions: (query) => api.get('/transactions', transactionQuery(query)),
  getTransaction: (id) => api.get(`/transactions/${id}`),
  createTransaction: (input) => api.post('/transactions', input),
};
