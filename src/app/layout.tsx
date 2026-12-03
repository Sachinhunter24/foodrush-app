import type { Metadata } from 'next'
import './globals.css'
import Header from '../components/Header'

export const metadata: Metadata = {
  title: 'Masala Junction | FoodRush Kitchens',
  description: 'Fresh pure-veg meals delivered with live kitchen and delivery tracking.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-gray-50 text-gray-900 dark:bg-neutral-950 dark:text-gray-100 antialiased min-h-screen flex flex-col transition-colors duration-200">
        <Header />
        <main className="flex-1">{children}</main>
      </body>
    </html>
  )
}
