import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpApi } from './http';

function mockFetch(body: unknown = {}, status = 200) {
  const fn = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
    Promise.resolve(
      status === 204 ? new Response(null, { status }) : new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
    ),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}
const call = (fn: ReturnType<typeof mockFetch>) => {
  const [url, init] = fn.mock.calls[0]!;
  return { url, method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined };
};

afterEach(() => vi.unstubAllGlobals());

describe('httpApi memetakan method ke endpoint kontrak', () => {
  it('login → POST /api/auth/login', async () => {
    const fetchFn = mockFetch({ user: { id: 1, username: 'admin' } });
    await expect(httpApi.login({ username: 'admin', password: 'x' })).resolves.toEqual({ user: { id: 1, username: 'admin' } });
    expect(call(fetchFn)).toEqual({ url: '/api/auth/login', method: 'POST', body: { username: 'admin', password: 'x' } });
  });

  it('logout → POST /api/auth/logout (204)', async () => {
    const fetchFn = mockFetch(undefined, 204);
    await expect(httpApi.logout()).resolves.toBeUndefined();
    expect(call(fetchFn)).toMatchObject({ url: '/api/auth/logout', method: 'POST' });
  });

  it('me → GET /api/auth/me', async () => {
    const fetchFn = mockFetch({ user: { id: 1, username: 'admin' } });
    await httpApi.me();
    expect(call(fetchFn)).toMatchObject({ url: '/api/auth/me', method: 'GET' });
  });

  it('listItems meneruskan query', async () => {
    const fetchFn = mockFetch({ data: [] });
    await httpApi.listItems({ q: 'pulpen', low_stock: true, sort: '-stock' });
    expect(call(fetchFn).url).toBe('/api/items?q=pulpen&low_stock=true&sort=-stock');
  });

  it('listTransactions menggabungkan type dengan koma', async () => {
    const fetchFn = mockFetch({ data: [], meta: { page: 1, page_size: 50, total: 0 } });
    await httpApi.listTransactions({ type: ['IN', 'ADJUST'], item_id: 3 });
    expect(call(fetchFn).url).toBe('/api/transactions?item_id=3&type=IN%2CADJUST');
  });

  it('createTransaction → POST /api/transactions', async () => {
    const fetchFn = mockFetch({ transaction: {}, item: {} });
    await httpApi.createTransaction({ item_id: 1, type: 'OUT', quantity: 3 });
    expect(call(fetchFn)).toEqual({ url: '/api/transactions', method: 'POST', body: { item_id: 1, type: 'OUT', quantity: 3 } });
  });

  it('updateItem → PATCH /api/items/:id', async () => {
    const fetchFn = mockFetch({});
    await httpApi.updateItem(5, { is_active: false });
    expect(call(fetchFn)).toEqual({ url: '/api/items/5', method: 'PATCH', body: { is_active: false } });
  });
});
