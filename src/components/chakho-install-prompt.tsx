'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

const DISMISS_KEY = 'chakho_pwa_dismissed_until'

export default function ChakhoInstallPrompt() {
  const pathname = usePathname()
  const [deferredPrompt, setDeferredPrompt] = useState<InstallPromptEvent | null>(null)
  const [visits, setVisits] = useState(0)
  const [isIOS, setIsIOS] = useState(false)
  const [visible, setVisible] = useState(false)
  const [iosHelp, setIosHelp] = useState(false)

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone)

    if (isStandalone) return

    const ua = navigator.userAgent
    setIsIOS(/iPad|iPhone|iPod/.test(ua))

    // Count one visit per browser session, not every page navigation.
    if (!sessionStorage.getItem('chakho_pwa_counted_session')) {
      sessionStorage.setItem('chakho_pwa_counted_session', '1')
      const count = Number(localStorage.getItem('chakho_pwa_visits') || '0') + 1
      localStorage.setItem('chakho_pwa_visits', String(count))
      setVisits(count)
    } else {
      setVisits(Number(localStorage.getItem('chakho_pwa_visits') || '1'))
    }

    const onInstallAvailable = (event: Event) => {
      event.preventDefault()
      setDeferredPrompt(event as InstallPromptEvent)
    }

    const onInstalled = () => {
      setVisible(false)
      setDeferredPrompt(null)
    }

    window.addEventListener('beforeinstallprompt', onInstallAvailable)
    window.addEventListener('appinstalled', onInstalled)

    return () => {
      window.removeEventListener('beforeinstallprompt', onInstallAvailable)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  useEffect(() => {
    const onTrackingPage = pathname?.startsWith('/track') ?? false
    if (!onTrackingPage && visits < 2) return

    const dismissedUntil = Number(localStorage.getItem(DISMISS_KEY) || '0')
    if (Date.now() < dismissedUntil) return

    const timer = window.setTimeout(() => setVisible(true), onTrackingPage ? 12000 : 25000)
    return () => window.clearTimeout(timer)
  }, [pathname, visits])

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, String(Date.now() + 14 * 24 * 60 * 60 * 1000))
    setVisible(false)
    setIosHelp(false)
  }

  const install = async () => {
    if (!deferredPrompt) return
    await deferredPrompt.prompt()
    const choice = await deferredPrompt.userChoice
    setDeferredPrompt(null)
    setVisible(false)
    if (choice.outcome === 'dismissed') dismiss()
  }

  const customerRoute =
    pathname === '/' ||
    pathname === '/customer' ||
    pathname === '/cart' ||
    pathname === '/track' ||
    pathname === '/orders' ||
    pathname?.startsWith('/orders/') ||
    pathname === '/login' ||
    pathname === '/profile' ||
    pathname?.startsWith('/profile/')

  if (!customerRoute || !visible || (!deferredPrompt && !isIOS)) return null

  return (
    <aside
      role="dialog"
      aria-label="Add Chakho to home screen"
      className="fixed bottom-4 left-3 right-3 z-[100] mx-auto max-w-md rounded-2xl border border-gray-200 bg-white p-4 text-gray-900 shadow-2xl"
    >
      <div className="flex items-start gap-3">
        <img
          src="/icons/chakho-180.png"
          alt=""
          width="48"
          height="48"
          className="h-12 w-12 rounded-xl"
        />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Chakho ko home screen par rakhein</p>
          <p className="mt-1 text-sm text-gray-600">
            Agli baar bina search kiye seedha Chakho kholein aur order karein.
          </p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss install suggestion"
          className="rounded-lg px-2 py-1 text-xl leading-none text-gray-500"
        >
          ×
        </button>
      </div>

      {isIOS && iosHelp && (
        <p className="mt-3 rounded-xl bg-gray-50 p-3 text-sm text-gray-700">
          Safari mein Share button dabayein, phir “Add to Home Screen” chunein.
        </p>
      )}

      <div className="mt-3 flex items-center justify-end gap-3">
        <button type="button" onClick={dismiss} className="px-3 py-2 text-sm text-gray-600">
          Abhi nahi
        </button>
        {isIOS ? (
          <button
            type="button"
            onClick={() => setIosHelp((value) => !value)}
            className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white"
          >
            {iosHelp ? 'Band karein' : 'Kaise add karein'}
          </button>
        ) : (
          <button
            type="button"
            onClick={install}
            className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white"
          >
            Add Chakho
          </button>
        )}
      </div>
    </aside>
  )
}
