import { describe, expect, it, vi } from 'vitest';
import { createMockApi } from './mock';
import { withSessionGuard } from './session-guard';

describe('withSessionGuard', () => {
  it('memanggil onExpired saat panggilan gagal 401, dan tetap meneruskan error', async () => {
    const api = createMockApi({ delayMs: 0, loggedIn: false });
    const onExpired = vi.fn();
    const guarded = withSessionGuard(api, onExpired);
    await expect(guarded.listItems()).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(onExpired).toHaveBeenCalledOnce();
  });

  it('tidak bereaksi pada error lain atau panggilan yang berhasil', async () => {
    const api = createMockApi({ delayMs: 0 });
    const onExpired = vi.fn();
    const guarded = withSessionGuard(api, onExpired);
    await guarded.listItems();
    await expect(guarded.getItem(999)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(onExpired).not.toHaveBeenCalled();
  });

  it('login, me, dan logout tidak dijaga (401 di sana memang wajar)', async () => {
    const api = createMockApi({ delayMs: 0, loggedIn: false });
    const onExpired = vi.fn();
    const guarded = withSessionGuard(api, onExpired);
    await expect(guarded.me()).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(guarded.login({ username: 'admin', password: 'salah' })).rejects.toBeDefined();
    expect(onExpired).not.toHaveBeenCalled();
  });

  it('method sinkron (mis. failNext di mock) tetap berfungsi', () => {
    const guarded = withSessionGuard(createMockApi({ delayMs: 0 }), vi.fn());
    expect(() => guarded.failNext('VALIDATION_ERROR')).not.toThrow();
  });
});
