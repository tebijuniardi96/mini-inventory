import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { AppError, errorHandler } from './errors.js';

function appThrowing(err: unknown) {
  const app = express();
  app.get('/', () => {
    throw err;
  });
  app.use(errorHandler);
  return app;
}

describe('errorHandler', () => {
  it('mengirim AppError beserta details', async () => {
    const details = { item_id: 1, requested: 3 };
    const res = await request(appThrowing(new AppError(422, 'INSUFFICIENT_STOCK', 'Stok tidak cukup.', details))).get('/');
    expect(res.status).toBe(422);
    expect(res.body).toEqual({ error: { code: 'INSUFFICIENT_STOCK', message: 'Stok tidak cukup.', details } });
  });

  it('memetakan ZodError ke 422 VALIDATION_ERROR per field', async () => {
    const parsed = z.object({ sku: z.string({ error: 'SKU wajib diisi.' }) }).safeParse({});
    const res = await request(appThrowing(parsed.error)).get('/');
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual([{ field: 'sku', message: 'SKU wajib diisi.' }]);
  });

  it('menyembunyikan detail error tak terduga di balik 500 INTERNAL_ERROR', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(appThrowing(new Error('rahasia internal'))).get('/');
    spy.mockRestore();
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server.' } });
  });
});
