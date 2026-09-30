import type { MetadataRoute } from 'next'

// Served at /manifest.webmanifest. Installable PWA baseline: no service
// worker, no offline caching (deliberately; add one per app if it needs it).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Notes',
    short_name: 'Notes',
    description: 'next-neon-vercel profile skeleton',
    start_url: '/notes',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#fafbfd',
    theme_color: '#1a6b8a',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
