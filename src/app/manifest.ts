import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Chakho - Food Delivery',
    short_name: 'Chakho',
    description: 'Fresh pure-veg meals delivered with live kitchen and delivery tracking.',
    start_url: '/customer',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone'],
    orientation: 'portrait',
    background_color: '#f9fafb',
    theme_color: '#087d78',
    icons: [
      {
        src: '/icons/chakho-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/chakho-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  }
}
