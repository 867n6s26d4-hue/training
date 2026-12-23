import { defineConfig } from 'vitest/config';
import { execSync } from 'node:child_process';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

/** Kort commit-id för versionsraden i Inställningar. Cloudflare sätter WORKERS_CI_COMMIT_SHA, lokalt frågas git. */
function commitId(): string {
  const env = process.env.WORKERS_CI_COMMIT_SHA ?? process.env.CF_PAGES_COMMIT_SHA;
  if (env) return env.slice(0, 7);
  try {
    return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || 'lokal';
  } catch {
    return 'lokal';
  }
}

export default defineConfig({
  define: {
    __APP_COMMIT__: JSON.stringify(commitId()),
    __APP_BUILT__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      // Registreringen sköts av src/update.ts, som aldrig laddar om sidan mitt i ett pass
      injectRegister: false,
      includeAssets: ['apple-touch-icon.png', 'favicon.png'],
      // Typsnittet ska finnas offline, annars byter hemskärmen utseende utan nät
      // skipWaiting och clientsClaim sätts uttryckligen: utan pluginens egen registrering läggs de inte till,
      // och då blir en ny version liggande i väntan tills appen stängts helt
      workbox: { globPatterns: ['**/*.{js,css,html,woff2,mp3,json}'], skipWaiting: true, clientsClaim: true, cleanupOutdatedCaches: true },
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
