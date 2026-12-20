import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png', 'favicon.png'],
      // Typsnittet ska finnas offline, annars byter hemskärmen utseende utan nät
      workbox: { globPatterns: ['**/*.{js,css,html,woff2,mp3,json}'] },
      manifest: {
        name: 'Garagepasset',
        short_name: 'Garagepasset',
        description: 'Träningslogg och intervalltimer för hemmaträning',
        lang: 'sv',
        start_url: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0e0f11',
        theme_color: '#0e0f11',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
