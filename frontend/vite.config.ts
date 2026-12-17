import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

export default defineConfig(({ mode }) => {
  // Baca .env di root (sama dengan backend) supaya proxy /api selalu ke PORT backend.
  // Variabel environment proses (mis. dari docker-compose) tetap diutamakan.
  const env = { ...loadEnv(mode, ROOT_DIR, ''), ...process.env };

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': path.resolve(import.meta.dirname, 'src') },
    },
    // Hanya variabel ber-prefix VITE_ dari .env root yang boleh sampai ke kode klien.
    envDir: ROOT_DIR,
    server: {
      port: 5173,
      strictPort: true,
      // Di Docker diset 0.0.0.0 lewat VITE_HOST agar bisa diakses dari host.
      host: env.VITE_HOST ?? 'localhost',
      proxy: {
        '/api': { target: `http://localhost:${env.PORT ?? '3100'}` },
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
    },
  };
});
