import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, buildUrl } from './client';

function mockFetch(response: Response | Error) {
  const fn = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => vi.unstubAllGlobals());

describe('buildUrl', () => {
  it('menambahkan prefix /api dan membuang query kosong', () => {
    expect(buildUrl('/items', { q: 'pulpen', category: '', low_stock: true, page: undefined })).toBe(
      '/api/items?q=pulpen&low_stock=true',
    );
    expect(buildUrl('/dashboard')).toBe('/api/dashboard');
  });
});

describe('api', () => {
  it('GET mengembalikan JSON', async () => {
    const fetchFn = mockFetch(json(200, { data: [] }));
    await expect(api.get('/items')).resolves.toEqual({ data: [] });
    expect(fetchFn).toHaveBeenCalledWith('/api/items', expect.objectContaining({ method: 'GET', body: undefined }));
  });

  it('POST selalu mengirim Content-Type JSON, walau tanpa body', async () => {
    const fetchFn = mockFetch(new Response(null, { status: 204 }));
    await expect(api.post('/auth/logout')).resolves.toBeUndefined();
    const init = fetchFn.mock.calls[0]![1]!;
    expect(init.headers).toMatchObject({ 'Content-Type': 'application/json' });
    expect(init.body).toBe('{}');
  });

  it('melempar ApiError sesuai format error kontrak', async () => {
    const details = { shortfall_date: '2026-12-05' };
    mockFetch(json(422, { error: { code: 'INSUFFICIENT_STOCK', message: 'Stok tidak cukup.', details } }));
    const err = await api.post('/transactions', {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 422, code: 'INSUFFICIENT_STOCK', message: 'Stok tidak cukup.', details });
  });

  it('mengubah kegagalan jaringan menjadi ApiError berbahasa Indonesia', async () => {
    mockFetch(new TypeError('Failed to fetch'));
    await expect(api.get('/items')).rejects.toMatchObject({ code: 'NETWORK_ERROR', message: 'Tidak dapat terhubung ke server.' });
  });

  it('menangani respons error yang bukan JSON', async () => {
    mockFetch(new Response('Bad Gateway', { status: 502 }));
    await expect(api.get('/items')).rejects.toMatchObject({ status: 502, code: 'UNKNOWN_ERROR' });
  });
});
