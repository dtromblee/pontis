import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';
import { execSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname);
const build = (() => {
  let sha = 'dev';
  try { sha = execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim(); } catch { /* not a git checkout */ }
  return `${sha}-${new Date().toISOString().slice(0, 10)}`;
})();

export default defineConfig({
  root,
  define: { __PONTIS_BUILD__: JSON.stringify(build) },
  base: process.env.PONTIS_BASE ?? '/',
  resolve: { alias: { '@': path.join(root, 'src') } },
  build: { outDir: path.resolve(root, '..', process.env.PONTIS_OUT ?? 'dist'), emptyOutDir: true },
  server: { port: 5173, host: true },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Pontis — Spanish & French',
        short_name: 'Pontis',
        description: 'A Spanish and French course from mid-beginner to advanced intermediate.',
        theme_color: '#1f2a44',
        background_color: '#fbf7f0',
        display: 'standalone',
        start_url: '.',
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,json,woff2}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/audio/'),
            handler: 'CacheFirst',
            options: { cacheName: 'pontis-audio', expiration: { maxEntries: 40000 } }
          }
        ]
      }
    })
  ],
  test: {
    root,
    environment: 'node',
    include: ['src/**/*.test.ts', '../tools/**/*.test.ts']
  }
});
