'use client'

import { useEffect } from 'react'

export default function ChakhoPwaRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return

    const register = () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' })
        .catch((error) => {
          console.error('Chakho service worker registration failed:', error)
        })
    }

    if (document.readyState === 'complete') {
      register()
    } else {
      window.addEventListener('load', register, { once: true })
    }

    return () => window.removeEventListener('load', register)
  }, [])

  return null
}
