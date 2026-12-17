import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '@/api/client';
import { apiMode, defaultApi, loginHint } from '@/api';
import { withSessionGuard } from '@/api/session-guard';
import type { InventoryApi, User } from '@/api/types';
import { Button } from '@/components/ui/button';
import { LoginPage } from '@/features/auth/LoginPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { InventoryPage } from '@/features/inventory/InventoryPage';
import { TransactionsPage } from '@/features/transactions/TransactionsPage';

type AuthState =
  | { status: 'checking' }
  | { status: 'anonymous'; notice?: string }
  | { status: 'authenticated'; user: User };

const PAGES = { dashboard: 'Dashboard', inventory: 'Inventaris', transactions: 'Riwayat' } as const;
type PageKey = keyof typeof PAGES;

export interface AppProps {
  api?: InventoryApi;
  loginHint?: string;
  /** Tombol unduh CSV aktif. Default: hanya di mode http. */
  canExport?: boolean;
}

export default function App({ api = defaultApi, loginHint: hint = loginHint, canExport = apiMode === 'http' }: AppProps) {
  const [auth, setAuth] = useState<AuthState>({ status: 'checking' });
  const [page, setPage] = useState<PageKey>('dashboard');
  // Saat keluar dengan sengaja, 401 dari request yang masih berjalan bukan "sesi berakhir".
  const loggingOut = useRef(false);

  // Sesi habis di tengah pemakaian → kembali ke login dengan pesan.
  const guardedApi = useMemo(
    () =>
      withSessionGuard(api, () => {
        if (loggingOut.current) return;
        setAuth((prev) =>
          prev.status === 'authenticated' ? { status: 'anonymous', notice: 'Sesi Anda berakhir. Silakan masuk kembali.' } : prev,
        );
      }),
    [api],
  );

  useEffect(() => {
    let cancelled = false;
    api.me().then(
      ({ user }) => !cancelled && setAuth({ status: 'authenticated', user }),
      (err: unknown) => {
        if (cancelled) return;
        const expected = err instanceof ApiError && err.code === 'UNAUTHENTICATED';
        setAuth({ status: 'anonymous', notice: expected ? undefined : (err as Error).message });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [api]);

  async function logout() {
    loggingOut.current = true;
    try {
      await api.logout();
    } finally {
      setAuth({ status: 'anonymous', notice: 'Anda sudah keluar.' });
    }
  }

  if (auth.status === 'checking') {
    return (
      <main className="flex min-h-svh items-center justify-center p-6">
        <p role="status" className="text-muted-foreground">
          Memeriksa sesi…
        </p>
      </main>
    );
  }

  if (auth.status === 'anonymous') {
    return (
      <LoginPage
        api={api}
        notice={auth.notice}
        hint={hint}
        onLoggedIn={(user) => {
          loggingOut.current = false;
          setPage('dashboard');
          setAuth({ status: 'authenticated', user });
        }}
      />
    );
  }

  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 p-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-semibold">Mini Inventory</span>
            <nav aria-label="Menu utama" className="flex gap-1">
              {(Object.keys(PAGES) as PageKey[]).map((key) => (
                <Button
                  key={key}
                  variant={page === key ? 'secondary' : 'ghost'}
                  className="min-h-11"
                  aria-current={page === key ? 'page' : undefined}
                  onClick={() => setPage(key)}
                >
                  {PAGES[key]}
                </Button>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground">
              Masuk sebagai <span className="font-medium text-foreground">{auth.user.username}</span>
            </span>
            <Button variant="outline" className="min-h-11 min-w-11" onClick={logout}>
              Keluar
            </Button>
          </div>
        </div>
      </header>
      {page === 'dashboard' && <DashboardPage api={guardedApi} onNavigate={setPage} />}
      {page === 'inventory' && <InventoryPage api={guardedApi} canExport={canExport} />}
      {page === 'transactions' && <TransactionsPage api={guardedApi} canExport={canExport} />}
    </div>
  );
}
