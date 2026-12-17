import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { VitePWA } from 'vite-plugin-pwa'

// `npm run dev:phone` serves over https on the local network so the iPhone camera works.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    react(),
    ...(mode === 'phone' ? [basicSsl()] : []),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Splits – תזונה ואימונים',
        short_name: 'Splits',
        lang: 'he',
        dir: 'rtl',
        display: 'standalone',
        start_url: './',
        background_color: '#1c1916',
        theme_color: '#1c1916',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        runtimeCaching: [
          {
            urlPattern: /openfoodfacts\.org/,
            handler: 'NetworkFirst',
            options: { cacheName: 'off', expiration: { maxEntries: 200 } },
          },
        ],
      },
    }),
  ],
  test: { environment: 'node' },
}))
