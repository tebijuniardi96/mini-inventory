import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ApiError } from '@/api/client';
import { createMockApi, MOCK_CREDENTIALS } from '@/api/mock';
import App from './App';

const TODAY = '2026-12-17';
const mock = (loggedIn: boolean) => createMockApi({ delayMs: 0, loggedIn, today: () => TODAY });

async function loginWith(username: string, password: string) {
  fireEvent.change(await screen.findByLabelText('Username'), { target: { value: username } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Masuk' }));
}

describe('App', () => {
  it('memeriksa sesi dulu, lalu menampilkan login jika belum masuk', async () => {
    render(<App api={mock(false)} loginHint="Petunjuk" />);
    expect(screen.getByRole('status')).toHaveTextContent('Memeriksa sesi…');
    expect(await screen.findByRole('heading', { name: 'Masuk' })).toBeInTheDocument();
    expect(screen.getByText('Petunjuk')).toBeInTheDocument();
  });

  it('login lalu menampilkan Dashboard dan nama user', async () => {
    render(<App api={mock(false)} />);
    await loginWith(MOCK_CREDENTIALS.username, MOCK_CREDENTIALS.password);
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByText('admin')).toBeInTheDocument();
    expect(await screen.findByRole('table', { name: 'Transaksi terakhir' })).toBeInTheDocument();
  });

  it('navigasi antara Dashboard, Inventaris, dan Riwayat', async () => {
    render(<App api={mock(true)} />);
    const nav = await screen.findByRole('navigation', { name: 'Menu utama' });
    expect(within(nav).getByRole('button', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');

    fireEvent.click(within(nav).getByRole('button', { name: 'Inventaris' }));
    expect(await screen.findByRole('heading', { name: 'Inventaris' })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Inventaris' })).toHaveAttribute('aria-current', 'page');

    fireEvent.click(within(nav).getByRole('button', { name: 'Riwayat' }));
    expect(await screen.findByRole('heading', { name: 'Riwayat transaksi' })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Riwayat' })).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByRole('table', { name: 'Riwayat transaksi' })).toBeInTheDocument();

    fireEvent.click(within(nav).getByRole('button', { name: 'Dashboard' }));
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  });

  it('tautan "Lihat semua" di Dashboard membuka Riwayat', async () => {
    render(<App api={mock(true)} />);
    await screen.findByRole('table', { name: 'Transaksi terakhir' });
    fireEvent.click(screen.getByRole('button', { name: 'Lihat semua' }));
    expect(await screen.findByRole('heading', { name: 'Riwayat transaksi' })).toBeInTheDocument();
  });

  it('langsung ke Dashboard jika sesi masih aktif', async () => {
    render(<App api={mock(true)} />);
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Masuk' })).not.toBeInTheDocument();
  });

  it('masuk kembali setelah keluar selalu mulai dari Dashboard', async () => {
    render(<App api={mock(true)} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Riwayat' }));
    await screen.findByRole('heading', { name: 'Riwayat transaksi' });
    fireEvent.click(screen.getByRole('button', { name: 'Keluar' }));
    await loginWith(MOCK_CREDENTIALS.username, MOCK_CREDENTIALS.password);
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  });

  it('Keluar mengakhiri sesi dan kembali ke halaman login', async () => {
    const api = mock(true);
    render(<App api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Keluar' }));
    expect(await screen.findByRole('heading', { name: 'Masuk' })).toBeInTheDocument();
    expect(await screen.findByText('Anda sudah keluar.')).toHaveAttribute('role', 'status');
    await expect(api.me()).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('sesi yang berakhir di tengah pemakaian membawa kembali ke login dengan pesan', async () => {
    const api = mock(true);
    render(<App api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Inventaris' }));
    await screen.findByRole('list', { name: 'Daftar barang' });

    await api.logout(); // sesi habis di server, UI belum tahu
    fireEvent.change(screen.getByLabelText('SKU'), { target: { value: 'BRG-100' } });
    fireEvent.change(screen.getByLabelText('Nama barang'), { target: { value: 'Spidol' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan barang' }));

    expect(await screen.findByRole('heading', { name: 'Masuk' })).toBeInTheDocument();
    expect(await screen.findByText('Sesi Anda berakhir. Silakan masuk kembali.')).toHaveAttribute('role', 'status');
  });

  it('error selain 401 saat cek sesi ditampilkan di halaman login', async () => {
    const api = mock(false);
    api.me = () => Promise.reject(new ApiError(0, 'NETWORK_ERROR', 'Tidak dapat terhubung ke server.'));
    render(<App api={api} />);
    expect(await screen.findByText('Tidak dapat terhubung ke server.')).toHaveAttribute('role', 'status');
    expect(screen.getByRole('heading', { name: 'Masuk' })).toBeInTheDocument();
  });
});
