import { useId, useState, type FormEvent } from 'react';
import { ApiError } from '@/api/client';
import type { FieldError, InventoryApi, User } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Field = 'username' | 'password';
type FieldErrors = Partial<Record<Field, string>>;

export interface LoginPageProps {
  api: Pick<InventoryApi, 'login'>;
  onLoggedIn: (user: User) => void;
  /** Pesan informasi, mis. "Sesi Anda berakhir". */
  notice?: string | null;
  /** Petunjuk tambahan (mode data contoh). */
  hint?: string;
}

/** US-01: halaman login. Kontrak §3.1 — POST /auth/login. */
export function LoginPage({ api, onLoggedIn, notice, hint }: LoginPageProps) {
  const uid = useId();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const errors: FieldErrors = {};
    if (!username.trim()) errors.username = 'Username wajib diisi.';
    if (!password) errors.password = 'Password wajib diisi.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      const { user } = await api.login({ username: username.trim(), password });
      onLoggedIn(user);
    } catch (err) {
      setPassword(''); // jangan biarkan password tersisa di form setelah gagal
      if (err instanceof ApiError && err.code === 'VALIDATION_ERROR' && Array.isArray(err.details)) {
        const next: FieldErrors = {};
        for (const d of err.details as FieldError[]) if (d.field === 'username' || d.field === 'password') next[d.field] ??= d.message;
        setFieldErrors(next);
      } else {
        setFormError(err instanceof Error && err.message ? err.message : 'Gagal masuk. Coba lagi.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  const field = (id: Field, label: string, value: string, onChange: (v: string) => void, type: string, autoComplete: string) => {
    const inputId = `${uid}-${id}`;
    const error = fieldErrors[id];
    return (
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={inputId}>{label}</Label>
        <Input
          id={inputId}
          type={type}
          autoComplete={autoComplete}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-error` : undefined}
          className="min-h-11"
          onChange={(e) => {
            onChange(e.target.value);
            setFieldErrors((f) => ({ ...f, [id]: undefined }));
          }}
        />
        {error && (
          <p id={`${inputId}-error`} className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    );
  };

  return (
    <main className="flex min-h-svh items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl">Masuk</h1>
          </CardTitle>
          <CardDescription>Mini Inventory — pencatatan stok toko.</CardDescription>
        </CardHeader>
        <CardContent>
          <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
            {notice && (
              <p role="status" className="rounded-md bg-muted p-3 text-sm">
                {notice}
              </p>
            )}
            {field('username', 'Username', username, setUsername, 'text', 'username')}
            {field('password', 'Password', password, setPassword, 'password', 'current-password')}
            {formError && (
              <p role="alert" className="text-sm text-destructive">
                {formError}
              </p>
            )}
            <Button type="submit" className="min-h-11 w-full" disabled={submitting}>
              {submitting ? 'Memproses…' : 'Masuk'}
            </Button>
            {hint && <p className="text-center text-xs text-muted-foreground">{hint}</p>}
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
