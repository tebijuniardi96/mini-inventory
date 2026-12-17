import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/client';
import { createMockApi, MOCK_CREDENTIALS } from '@/api/mock';
import { LoginPage } from './LoginPage';

const fill = (username: string, password: string) => {
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: username } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
};
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Masuk' }));

describe('LoginPage', () => {
  it('menampilkan form dengan autocomplete yang benar untuk pengelola password', () => {
    render(<LoginPage api={createMockApi({ delayMs: 0 })} onLoggedIn={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Masuk' })).toBeInTheDocument();
    expect(screen.getByLabelText('Username')).toHaveAttribute('autocomplete', 'username');
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password');
  });

  it('login berhasil memanggil onLoggedIn dengan user (username di-trim)', async () => {
    const onLoggedIn = vi.fn();
    render(<LoginPage api={createMockApi({ delayMs: 0, loggedIn: false })} onLoggedIn={onLoggedIn} />);
    fill(` ${MOCK_CREDENTIALS.username} `, MOCK_CREDENTIALS.password);
    submit();
    expect(await screen.findByRole('button', { name: 'Masuk' })).toBeEnabled();
    expect(onLoggedIn).toHaveBeenCalledWith({ id: 1, username: 'admin' });
  });

  it('menampilkan status memproses dan menonaktifkan tombol selama request', async () => {
    render(<LoginPage api={createMockApi({ delayMs: 50, loggedIn: false })} onLoggedIn={() => {}} />);
    fill('admin', 'admin123');
    submit();
    expect(screen.getByRole('button', { name: 'Memproses…' })).toBeDisabled();
    expect(await screen.findByRole('button', { name: 'Masuk' })).toBeEnabled();
  });

  it('password salah: pesan dari server dan field password dikosongkan', async () => {
    const onLoggedIn = vi.fn();
    render(<LoginPage api={createMockApi({ delayMs: 0, loggedIn: false })} onLoggedIn={onLoggedIn} />);
    fill('admin', 'salah-sekali');
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Username atau password salah.');
    expect(screen.getByLabelText('Password')).toHaveValue('');
    expect(screen.getByLabelText('Username')).toHaveValue('admin');
    expect(onLoggedIn).not.toHaveBeenCalled();
  });

  it('field kosong ditolak sebelum mengirim request', async () => {
    const api = { login: vi.fn() };
    render(<LoginPage api={api} onLoggedIn={() => {}} />);
    submit();
    expect(await screen.findByText('Username wajib diisi.')).toBeInTheDocument();
    expect(screen.getByText('Password wajib diisi.')).toBeInTheDocument();
    expect(screen.getByLabelText('Username')).toHaveAttribute('aria-invalid', 'true');
    expect(api.login).not.toHaveBeenCalled();
  });

  it('429: menampilkan pesan batas percobaan', async () => {
    const api = {
      login: vi.fn().mockRejectedValue(new ApiError(429, 'RATE_LIMITED', 'Terlalu banyak percobaan login. Coba lagi dalam 1 menit.')),
    };
    render(<LoginPage api={api} onLoggedIn={() => {}} />);
    fill('admin', 'apa-saja');
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Terlalu banyak percobaan login.');
  });

  it('422 dari server ditampilkan per field', async () => {
    const api = {
      login: vi.fn().mockRejectedValue(
        new ApiError(422, 'VALIDATION_ERROR', 'Data tidak valid.', [{ field: 'username', message: 'Username terlalu panjang.' }]),
      ),
    };
    render(<LoginPage api={api} onLoggedIn={() => {}} />);
    fill('admin', 'apa-saja');
    submit();
    expect(await screen.findByText('Username terlalu panjang.')).toBeInTheDocument();
  });

  it('menampilkan notice dan hint', () => {
    render(<LoginPage api={{ login: vi.fn() }} onLoggedIn={() => {}} notice="Sesi Anda berakhir." hint="Petunjuk mock" />);
    expect(screen.getByRole('status')).toHaveTextContent('Sesi Anda berakhir.');
    expect(screen.getByText('Petunjuk mock')).toBeInTheDocument();
  });
});
