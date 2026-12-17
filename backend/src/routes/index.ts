import { Router } from 'express';
import type { DB } from '../db/index.js';
import type { Authenticate } from '../lib/auth.js';
import type { LoginRateLimiter } from '../services/auth.js';
import { createAuthRouter } from './auth.js';
import { createDashboardRouter } from './dashboard.js';
import { createItemsRouter } from './items.js';
import { createTransactionsRouter } from './transactions.js';

export interface ApiRouterDeps {
  db: DB;
  /** Middleware wajib login untuk semua endpoint selain /auth/login dan /auth/logout (kontrak §1). */
  authenticate: Authenticate;
  limiter: LoginRateLimiter;
}

/**
 * Router /api. Ikuti docs/api-contract.md saat menambah endpoint.
 * Validasi input dengan Zod di route, logika bisnis di src/services/.
 * Semua endpoint di kontrak sudah ada.
 */
export function createApiRouter({ db, authenticate, limiter }: ApiRouterDeps): Router {
  const router = Router();
  router.use('/auth', createAuthRouter({ db, authenticate, limiter }));
  router.use('/dashboard', authenticate, createDashboardRouter(db));
  router.use('/items', authenticate, createItemsRouter(db));
  router.use('/transactions', authenticate, createTransactionsRouter(db));
  return router;
}
