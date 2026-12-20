import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function normalizeBasePath(raw?: string): string {
  const val = (raw ?? '/lovelo').trim();
  if (!val || val === '/') return '';
  return '/' + val.replace(/^\/+|\/+$/g, '');
}

const basePath = normalizeBasePath(process.env.BASE_PATH);

export default defineConfig({
  base: basePath ? `${basePath}/` : '/',
  plugins: [react(), tailwindcss()],
  define: {
    __APP_BASE_PATH__: JSON.stringify(basePath),
  },
  build: {
    outDir: 'dist/client',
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
      [`${basePath}/api`]: {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
      [`${basePath}/uploads`]: {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
});
