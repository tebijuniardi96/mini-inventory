import { ApiError } from './client';
import type { InventoryApi } from './types';

/** Method yang 401-nya memang diharapkan dan ditangani sendiri oleh pemanggil. */
const UNGUARDED = new Set<PropertyKey>(['login', 'me', 'logout']);

/**
 * Membungkus API: jika panggilan apa pun gagal dengan 401 UNAUTHENTICATED (sesi habis atau
 * dihapus), `onExpired` dipanggil agar aplikasi kembali ke halaman login. Error tetap diteruskan.
 */
export function withSessionGuard<T extends InventoryApi>(target: T, onExpired: () => void): T {
  return new Proxy(target, {
    get(obj, prop, receiver) {
      const value = Reflect.get(obj, prop, receiver);
      if (typeof value !== 'function' || UNGUARDED.has(prop)) return value;
      return (...args: unknown[]) => {
        const result = value.apply(obj, args);
        if (!(result instanceof Promise)) return result;
        return result.catch((err: unknown) => {
          if (err instanceof ApiError && err.code === 'UNAUTHENTICATED') onExpired();
          throw err;
        });
      };
    },
  });
}
