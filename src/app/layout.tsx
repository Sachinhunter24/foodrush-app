import type { Metadata, Viewport } from 'next'
import './globals.css'
import Header from '../components/Header'
import ChakhoPwaRegister from '../components/chakho-pwa-register'
import ChakhoInstallPrompt from '../components/chakho-install-prompt'

export const metadata: Metadata = {
  title: 'Chakho | Food Delivery',
  description: 'Fresh pure-veg meals delivered with live kitchen and delivery tracking.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Chakho',
  },
  icons: {
    icon: [
      { url: '/icons/chakho-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/chakho-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/chakho-180.png', sizes: '180x180', type: 'image/png' }],
  },
}

export const viewport: Viewport = {
  themeColor: '#087d78',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-gray-50 text-gray-900 dark:bg-neutral-950 dark:text-gray-100 antialiased min-h-screen flex flex-col transition-colors duration-200">
        <Header />
      <ChakhoPwaRegister />
      <ChakhoInstallPrompt />
        <main className="flex-1">{children}</main>
      </body>
    </html>
  )
}
