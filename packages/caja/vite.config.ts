import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // El .env vive en la raíz del repo, compartido con la API.
  envDir: '../..',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // Las fuentes van en el precache: la caja tiene que verse igual sin red.
      // Sin red, cualquier navegación abre la caja desde el precache; lo de /api nunca sale de ahí.
      workbox: { globPatterns: ['**/*.{js,css,html,svg,woff2}'], navigateFallbackDenylist: [/^\/api\//] },
      manifest: {
        name: 'MiKiosco',
        short_name: 'MiKiosco',
        description: 'Caja de mostrador',
        lang: 'es-AR',
        display: 'standalone',
        start_url: '/',
        background_color: '#f6f4ef',
        theme_color: '#1f3a2e',
        icons: [{ src: '/icono.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }]
      }
    })
  ],
  server: {
    port: 5173,
    // En desarrollo la API corre aparte; /api se pasa a ella.
    proxy: { '/api': `http://localhost:${process.env.API_PORT ?? 3000}` }
  }
})
