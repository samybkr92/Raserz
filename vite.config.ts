import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// Relative base so the build works from any subpath (GitHub Pages, Netlify, local file server).
export default defineConfig({
  base: './',
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    hmr: process.env.DISABLE_HMR !== 'true',
    watch: process.env.DISABLE_HMR === 'true' ? null : {},
  },
  preview: {
    allowedHosts: true,
  },
  build: { target: 'es2020', chunkSizeWarningLimit: 1200 },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Raserz',
        short_name: 'Raserz',
        description: 'Arcade buggy racing around the world: 22 drivers, 22 countries, ultimates, cups and leagues.',
        start_url: './',
        scope: './',
        display: 'fullscreen',
        orientation: 'landscape',
        background_color: '#0b0820',
        theme_color: '#1a1446',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest,glb}'],
        // Real cities (buildings, map data, facade kits) download when first raced, not at install.
        globIgnores: ['**/models/city/**', '**/models/paddock/**', '**/maps/**'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        // Cache the display fonts so the installed app looks right offline.
        runtimeCaching: [
          {
            // Track textures and skies load per track; keep them for offline play.
            urlPattern: /\/env\/.*\.(webp|hdr)$/i,
            handler: 'CacheFirst',
            options: { cacheName: 'env', expiration: { maxEntries: 80 } },
          },
          {
            urlPattern: /\/(models\/city|models\/paddock|maps|draco)\/.*\.(glb|json|webp|wasm|js)$/i,
            handler: 'CacheFirst',
            options: { cacheName: 'cities', expiration: { maxEntries: 120 } },
          },
          {
            urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
            handler: 'CacheFirst',
            options: { cacheName: 'fonts', expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
});
