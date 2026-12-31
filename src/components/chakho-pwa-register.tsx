'use client'

import { useEffect } from 'react'

export default function ChakhoPwaRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return

    let registration: ServiceWorkerRegistration | undefined
    let intervalId: number | undefined
    let disposed = false
    let refreshing = false

    const hadController = Boolean(navigator.serviceWorker.controller)

    const handleControllerChange = () => {
      if (!hadController || refreshing) return
      refreshing = true
      window.location.reload()
    }

    const checkForUpdate = () => {
      if (document.visibilityState !== 'visible' || !registration) return

      registration.update().catch((error) => {
        console.error('Chakho update check failed:', error)
      })
    }

    const register = async () => {
      try {
        registration = await navigator.serviceWorker.register('/sw.js', {
          scope: '/',
          updateViaCache: 'none',
        })

        if (disposed) return

        checkForUpdate()
        intervalId = window.setInterval(checkForUpdate, 60 * 60 * 1000)
      } catch (error) {
        console.error('Chakho service worker registration failed:', error)
      }
    }

    navigator.serviceWorker.addEventListener(
      'controllerchange',
      handleControllerChange
    )
    window.addEventListener('focus', checkForUpdate)
    document.addEventListener('visibilitychange', checkForUpdate)

    if (document.readyState === 'complete') {
      void register()
    } else {
      window.addEventListener('load', register, { once: true })
    }

    return () => {
      disposed = true
      if (intervalId !== undefined) window.clearInterval(intervalId)
      window.removeEventListener('load', register)
      window.removeEventListener('focus', checkForUpdate)
      document.removeEventListener('visibilitychange', checkForUpdate)
      navigator.serviceWorker.removeEventListener(
        'controllerchange',
        handleControllerChange
      )
    }
  }, [])

  return null
}
