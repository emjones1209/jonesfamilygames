import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // A new version installs and reloads at once; components/AppUpdater only
      // checks for one when no game is in progress
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'logo.png'],
      manifest: {
        name: 'Family Games Suite',
        short_name: 'Family Games',
        description: 'Ad-free games for the family — play on your iPad!',
        theme_color: '#1a1a2e',
        background_color: '#1a1a2e',
        display: 'standalone',
        orientation: 'any',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        // Shows notifications from the server (someone's arrived at your table)
        importScripts: ['push-sw.js'],
        // Everything the games need is saved on the device, so they all play offline
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // Workbox quietly leaves out any file over its 2 MB default — and the main
        // bundle (about 1.3 MB) grows with every game. Leaving it out would break
        // offline play altogether, so allow room to grow.
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        // (Trivia questions and dad jokes come from the server when there's a
        // connection; offline, the games fall back to ones kept on the device.)
      },
    }),
  ],
  server: {
    proxy: {
      '/api': 'http://localhost:3001',
      '/socket.io': {
        target: 'http://localhost:3001',
        ws: true,
      },
    },
  },
})
