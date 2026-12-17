import { Router } from 'express';
import type { DB } from '../db/index.js';
import { ringkasanDashboard } from '../services/riwayat.js';

/** /api/dashboard — PRD §5.5, kontrak §3.2. Dipasang di belakang `authenticate`. */
export function createDashboardRouter(db: DB): Router {
  const router = Router();
  router.get('/', (_req, res) => {
    res.json(ringkasanDashboard(db));
  });
  return router;
}
