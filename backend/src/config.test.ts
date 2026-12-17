import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BACKEND_ROOT, parseConfig } from './config.js';

describe('parseConfig', () => {
  it('memakai default yang masuk akal', () => {
    const c = parseConfig({});
    expect(c).toMatchObject({ nodeEnv: 'development', port: 3100, timeZone: 'Asia/Jakarta' });
    expect(c.databasePath).toBe(path.resolve(BACKEND_ROOT, 'data/mini_inventory.db'));
  });

  it('mempertahankan :memory: dan path absolut', () => {
    expect(parseConfig({ DATABASE_PATH: ':memory:' }).databasePath).toBe(':memory:');
    const abs = path.resolve('/tmp/x.db');
    expect(parseConfig({ DATABASE_PATH: abs }).databasePath).toBe(abs);
  });

  it('mewajibkan SESSION_SECRET minimal 32 karakter di production', () => {
    expect(() => parseConfig({ NODE_ENV: 'production' })).toThrow(/SESSION_SECRET/);
    expect(parseConfig({ NODE_ENV: 'production', SESSION_SECRET: 'x'.repeat(32) }).sessionSecret).toHaveLength(32);
  });

  it('menolak PORT yang bukan angka', () => {
    expect(() => parseConfig({ PORT: 'abc' })).toThrow(/PORT/);
  });
});
