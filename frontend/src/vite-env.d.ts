/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `http` (default) atau `mock`. Lihat src/api/index.ts dan .env.example. */
  readonly VITE_API?: 'mock' | 'http';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
