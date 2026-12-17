import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DB } from '../db/index.js';
import { initDatabase } from '../db/init.js';
import { verifyLogin } from '../services/auth.js';
import { runSetPassword } from './set-password.js';

const PASSWORD = 'password-test-123';

let db: DB;
beforeEach(() => {
  db = initDatabase(':memory:');
});
afterEach(() => db.close());

describe('runSetPassword', () => {
  it('menyetel password admin dari seed sehingga bisa login', async () => {
    expect(await runSetPassword(db, 'admin', [PASSWORD, PASSWORD])).toMatch(/^Password user admin diperbarui/);
    expect(await verifyLogin(db, 'admin', PASSWORD)).toEqual({ id: 1, username: 'admin' });
  });

  it('menerima satu entri tanpa konfirmasi (input dari pipe)', async () => {
    expect(await runSetPassword(db, 'kasir', [PASSWORD])).toBe('User kasir dibuat dengan password baru.');
  });

  it('menolak jika konfirmasi tidak sama, tanpa mengubah apa pun', async () => {
    await expect(runSetPassword(db, 'admin', [PASSWORD, 'lain-sekali-123'])).rejects.toThrow('Konfirmasi password tidak sama.');
    expect(await verifyLogin(db, 'admin', PASSWORD)).toBeNull();
  });

  it('menolak password terlalu pendek', async () => {
    await expect(runSetPassword(db, 'admin', ['pendek', 'pendek'])).rejects.toThrow(/minimal 8/);
  });
});
