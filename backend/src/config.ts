import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

/** Folder backend/ (sama untuk src/ saat dev dan dist/ saat build). */
export const BACKEND_ROOT = path.resolve(import.meta.dirname, '..');

const DEV_SESSION_SECRET = 'dev-only-secret-jangan-dipakai-di-produksi';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3100),
    TZ: z.string().min(1).default('Asia/Jakarta'),
    DATABASE_PATH: z.string().min(1).default('./data/mini_inventory.db'),
    SESSION_SECRET: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && (env.SESSION_SECRET?.length ?? 0) < 32) {
      ctx.addIssue({
        code: 'custom',
        path: ['SESSION_SECRET'],
        message: 'SESSION_SECRET wajib diisi minimal 32 karakter di mode production.',
      });
    }
  });

export interface Config {
  nodeEnv: 'development' | 'production' | 'test';
  port: number;
  timeZone: string;
  /** Path absolut ke file SQLite, atau ':memory:'. */
  databasePath: string;
  sessionSecret: string;
}

/** Membaca .env di root proyek (jika ada) tanpa menimpa variabel yang sudah diset. */
export function loadEnvFile(file = path.resolve(BACKEND_ROOT, '..', '.env')): void {
  if (fs.existsSync(file)) process.loadEnvFile(file);
}

export function parseConfig(env: NodeJS.ProcessEnv): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `- ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Konfigurasi environment tidak valid:\n${lines.join('\n')}`);
  }
  const e = result.data;
  return {
    nodeEnv: e.NODE_ENV,
    port: e.PORT,
    timeZone: e.TZ,
    databasePath:
      e.DATABASE_PATH === ':memory:' ? e.DATABASE_PATH : path.resolve(BACKEND_ROOT, e.DATABASE_PATH),
    sessionSecret: e.SESSION_SECRET || DEV_SESSION_SECRET,
  };
}
