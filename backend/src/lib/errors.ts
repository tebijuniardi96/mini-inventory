import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';

/** Error yang dikirim ke klien dalam format docs/api-contract.md §1.1. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

interface ErrorBody {
  error: { code: string; message: string; details?: unknown };
}

function body(code: string, message: string, details?: unknown): ErrorBody {
  return { error: details === undefined ? { code, message } : { code, message, details } };
}

// Kontrak §1: POST/PATCH (PUT ikut dijaga). DELETE tidak, karena tanpa body dan selalu 405 di API ini.
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH']);

/** Proteksi CSRF ringan: request yang mengubah data wajib ber-Content-Type JSON. */
export const requireJsonForWrites: RequestHandler = (req, _res, next) => {
  // Periksa header langsung: req.is() selalu null untuk request tanpa body (mis. POST /auth/logout).
  const isJson = /^application\/json\s*(;|$)/i.test(req.headers['content-type'] ?? '');
  if (WRITE_METHODS.has(req.method) && !isJson) {
    next(new AppError(400, 'BAD_REQUEST', 'Content-Type harus application/json.'));
    return;
  }
  next();
};

export const apiNotFound: RequestHandler = (_req, _res, next) => {
  next(new AppError(404, 'NOT_FOUND', 'Endpoint tidak ditemukan.'));
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json(body(err.code, err.message, err.details));
    return;
  }
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    res.status(422).json(body('VALIDATION_ERROR', 'Data tidak valid.', details));
    return;
  }
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json(body('BAD_REQUEST', 'Format JSON tidak valid.'));
    return;
  }
  console.error(err);
  res.status(500).json(body('INTERNAL_ERROR', 'Terjadi kesalahan pada server.'));
};
