import { Router, type Request } from 'express';
import { z } from 'zod';
import type { DB } from '../db/index.js';
import { currentUser, type Authenticate } from '../lib/auth.js';
import { AppError } from '../lib/errors.js';
import { verifyLogin, type LoginRateLimiter } from '../services/auth.js';

export const SESSION_COOKIE = 'sid';

const loginSchema = z.object({
  username: z.string({ error: 'Username wajib diisi.' }).trim().min(1, { error: 'Username wajib diisi.' }),
  password: z.string({ error: 'Password wajib diisi.' }).min(1, { error: 'Password wajib diisi.' }),
});

// Callback express-session → Promise.
const regenerate = (req: Request) => new Promise<void>((ok, fail) => req.session.regenerate((e) => (e ? fail(e) : ok())));
const save = (req: Request) => new Promise<void>((ok, fail) => req.session.save((e) => (e ? fail(e) : ok())));
const destroy = (req: Request) => new Promise<void>((ok, fail) => req.session.destroy((e) => (e ? fail(e) : ok())));

export interface AuthRouterDeps {
  db: DB;
  authenticate: Authenticate;
  limiter: LoginRateLimiter;
}

/** /api/auth — US-01, docs/api-contract.md §3.1. */
export function createAuthRouter({ db, authenticate, limiter }: AuthRouterDeps): Router {
  const router = Router();

  router.post('/login', async (req, res) => {
    const key = req.ip ?? 'unknown';
    if (limiter.isBlocked(key)) {
      throw new AppError(429, 'RATE_LIMITED', 'Terlalu banyak percobaan login. Coba lagi dalam 1 menit.');
    }

    const { username, password } = loginSchema.parse(req.body);
    const user = await verifyLogin(db, username, password);
    if (!user) {
      limiter.recordFailure(key);
      // Pesan umum: tidak membedakan username salah atau password salah.
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Username atau password salah.');
    }

    limiter.reset(key);
    await regenerate(req); // ID sesi baru setiap login (mencegah session fixation)
    req.session.userId = user.id;
    await save(req);
    res.json({ user });
  });

  // Tetap 204 walaupun belum login (kontrak).
  router.post('/logout', async (req, res) => {
    if (req.session?.userId !== undefined) await destroy(req);
    res.clearCookie(SESSION_COOKIE, { path: '/', httpOnly: true, sameSite: 'lax' });
    res.status(204).end();
  });

  router.get('/me', authenticate, (_req, res) => {
    res.json({ user: currentUser(res) });
  });

  return router;
}
