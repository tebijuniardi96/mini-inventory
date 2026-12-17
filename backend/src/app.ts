import crypto from 'node:crypto';
import express, { type Express } from 'express';
import session from 'express-session';
import type { DB } from './db/index.js';
import { createRequireSession, type Authenticate } from './lib/auth.js';
import { apiNotFound, errorHandler, requireJsonForWrites } from './lib/errors.js';
import { SqliteSessionStore } from './lib/session-store.js';
import { SESSION_COOKIE } from './routes/auth.js';
import { createApiRouter } from './routes/index.js';
import { LoginRateLimiter } from './services/auth.js';

/** Sesi berlaku 8 jam sejak login (kontrak §1). */
export const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000;

export interface AppDeps {
  db: DB;
  /** Untuk menandatangani cookie. Default: acak per proses (sesi hilang saat restart). Server memakai SESSION_SECRET. */
  sessionSecret?: string;
  /** Default: SqliteSessionStore di database yang sama. */
  sessionStore?: session.Store;
  /** Default: wajib login lewat sesi. Test bisa menyuntikkan user yang sudah login. */
  authenticate?: Authenticate;
  /** Default: 5 gagal per menit per IP. */
  loginLimiter?: LoginRateLimiter;
}

export function createApp({
  db,
  sessionSecret = crypto.randomBytes(32).toString('hex'),
  sessionStore = new SqliteSessionStore(db),
  authenticate = createRequireSession(db),
  loginLimiter = new LoginRateLimiter(),
}: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');

  app.use(
    '/api',
    requireJsonForWrites,
    express.json({ limit: '100kb' }),
    session({
      name: SESSION_COOKIE,
      secret: sessionSecret,
      store: sessionStore,
      resave: false,
      saveUninitialized: false, // cookie hanya dibuat setelah login
      rolling: false, // berlaku 8 jam sejak login, tidak diperpanjang
      cookie: { httpOnly: true, sameSite: 'lax', secure: 'auto', path: '/', maxAge: SESSION_MAX_AGE_MS },
    }),
  );
  app.use('/api', createApiRouter({ db, authenticate, limiter: loginLimiter }));
  app.use('/api', apiNotFound);
  app.use(errorHandler);

  return app;
}
