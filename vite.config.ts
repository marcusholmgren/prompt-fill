import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    tailwindcss(),
    svelte(),
    // Precaches the app shell, fonts and icons so PromptFill loads fully offline.
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'PromptFill — Prompt Workspace',
        short_name: 'PromptFill',
        description: 'Fill prompt templates and keep a local prompt library, entirely in your browser.',
        theme_color: '#4f46e5',
        background_color: '#f9f9ff',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        // Latin font subsets are precached; other scripts load on demand (system font fallback offline).
        globPatterns: ['**/*.{js,css,html,svg}', '**/*-latin-*.woff2', '**/*-latin-ext-*.woff2'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
});
