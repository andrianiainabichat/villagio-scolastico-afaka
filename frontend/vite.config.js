import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Le proxy ci-dessous ne sert qu'au développement local (npm run dev).
// En production, le frontend appelle l'URL publique définie dans VITE_API_URL.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': { target: process.env.VITE_DEV_API_TARGET || 'http://127.0.0.1:4000', changeOrigin: true } },
  },
});
