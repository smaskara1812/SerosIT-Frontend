import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => ({
  // `npm run build` (mode=production) and `npm run build:dev`
  // (mode=development) would otherwise both write to dist/ and clobber
  // each other — separate output dirs so both builds can coexist and
  // `preview`/`preview:dev` each serve the one they actually built.
  build: {
    outDir: mode === 'development' ? 'dist-dev' : 'dist',
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'SerosIS',
        short_name: 'SerosIS',
        start_url: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#1a3f7a',
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
    }),
  ],
  // The PDF viewer on the public offer page is loaded lazily, so Vite would only find pdfjs-dist when someone first opens a letter, re-bundle it then and answer
  // "504 Outdated Optimize Dep" (shown as "Importing a module script failed"). Bundling it up front avoids that.
  optimizeDeps: { include: ['pdfjs-dist'] },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    // A production build (npm run build) rewrites dist/; the dev server must not reload the open page because of it.
    watch: { ignored: ['**/dist/**', '**/dist-dev/**'] },
    proxy: {
      // Same-origin in dev: the frontend calls relative /api/* paths and Vite
      // forwards them to Django, so no CORS handling is needed locally.
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
}))