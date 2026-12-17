import type { RequestHandler, Response } from 'express';
import type { DB } from '../db/index.js';
import { findUser } from '../services/auth.js';
import { AppError } from './errors.js';

declare module 'express-session' {
  interface SessionData {
    /** Diisi saat login berhasil (routes/auth.ts). */
    userId?: number;
  }
}

export interface SessionUser {
  id: number;
  username: string;
}

/** Locals yang diisi middleware autentikasi untuk route sesudahnya. */
export interface AuthLocals {
  user?: SessionUser;
}

/**
 * Middleware yang memastikan request sudah login dan mengisi `res.locals.user`.
 * Bisa diganti lewat `createApp({ authenticate })`, mis. di test.
 */
export type Authenticate = RequestHandler;

const unauthenticated = () => new AppError(401, 'UNAUTHENTICATED', 'Silakan login terlebih dahulu.');

/**
 * Wajib login (docs/api-contract.md §1): membaca user dari sesi cookie `sid`.
 * User dimuat ulang dari database setiap request, jadi user yang dihapus langsung kehilangan akses.
 */
export function createRequireSession(db: DB): Authenticate {
  return (req, res, next) => {
    const userId = req.session?.userId;
    const user = userId === undefined ? null : findUser(db, userId);
    if (!user) {
      next(unauthenticated());
      return;
    }
    (res.locals as AuthLocals).user = user;
    next();
  };
}

/** User yang sedang login; hanya dipanggil di route yang dilindungi `authenticate`. */
export function currentUser(res: Response): SessionUser {
  const user = (res.locals as AuthLocals).user;
  if (!user) throw unauthenticated();
  return user;
}
