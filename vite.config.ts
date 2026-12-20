import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function normalizeBasePath(raw?: string): string {
  const val = (raw ?? '/lovelo').trim();
  if (!val || val === '/') return '';
  return '/' + val.replace(/^\/+|\/+$/g, '');
}

const isCapacitorLocal = process.env.CAPACITOR_LOCAL === '1';
const apiBasePath = normalizeBasePath(process.env.BASE_PATH);
const routerBasePath = isCapacitorLocal ? '' : apiBasePath;
const apiOrigin = isCapacitorLocal
  ? (process.env.NATIVE_API_ORIGIN || 'https://ovochat.xyz').replace(/\/+$/, '')
  : '';

export default defineConfig({
  base: routerBasePath ? `${routerBasePath}/` : '/',
  plugins: [react(), tailwindcss()],
  define: {
    __APP_BASE_PATH__: JSON.stringify(routerBasePath),
    __APP_API_ORIGIN__: JSON.stringify(apiOrigin),
    __APP_API_BASE_PATH__: JSON.stringify(apiBasePath),
    __APP_LOCAL_NATIVE__: JSON.stringify(isCapacitorLocal),
  },
  build: {
    outDir: isCapacitorLocal ? 'dist/android-web' : 'dist/client',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks: {
          motion: ['motion'],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      [`${apiBasePath}/api`]: {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
      [`${apiBasePath}/uploads`]: {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
});
