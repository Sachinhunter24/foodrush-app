'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { ShoppingBag, ClipboardList, UtensilsCrossed } from 'lucide-react'
import { createClient } from '../../lib/supabase/client'
import { useCartStore } from '../../lib/cartStore'
import {
  applyThemeMode,
  getInitialLetter,
  getStoredAvatar,
  getStoredThemeMode,
} from '../lib/themeEngine'

const supabase = createClient()
const ACTIVE_STATUSES = [
  'CONFIRMED',
  'PREPARING',
  'READY_FOR_PICKUP',
  'OUT_FOR_DELIVERY',
]

export default function Header() {
  const pathname = usePathname()
  const router = useRouter()
  const cartCount = useCartStore((state) => state.getTotalItems())
  const setCartUser = useCartStore((state) => state.setCartUser)
  const [hasActiveOrder, setHasActiveOrder] = useState(false)
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [initial, setInitial] = useState('U')
  const [avatarUrl, setAvatarUrl] = useState('')

  useEffect(() => {
    applyThemeMode(getStoredThemeMode())
    setAvatarUrl(getStoredAvatar())

    const onAvatarChange = () => setAvatarUrl(getStoredAvatar())
    window.addEventListener('chakho-avatar-change', onAvatarChange)

    const syncUserAndOrders = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return
      }
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return
      }

      try {
        const { data, error } = await supabase.auth.getUser()
        if (error) return

        const user = data?.user ?? null
        setCartUser(user?.id ?? null)
        setIsLoggedIn(Boolean(user))
        setInitial(getInitialLetter(user?.user_metadata?.full_name, user?.email))

        if (!user) {
          setHasActiveOrder(false)
          return
        }

        const { data: profile } = await supabase
          .from('profiles')
          .select('full_name')
          .eq('id', user.id)
          .maybeSingle()

        if (profile?.full_name || user.email) {
          setInitial(getInitialLetter(profile?.full_name, user?.email))
        }

        const { data: sessionData } = await supabase.auth.getSession()
        const token = sessionData.session?.access_token
        if (!token) {
          setHasActiveOrder(false)
          return
        }
        const response = await fetch('/api/orders/list?scope=customer', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        })
        if (!response.ok) return
        const result = await response.json()
        const orders = Array.isArray(result.orders) ? result.orders : []
        setHasActiveOrder(orders.some((order: { status?: string }) =>
          ACTIVE_STATUSES.includes(String(order.status || '').toUpperCase())
        ))
      } catch {
        // Silent fallback on transient fetch/network error
      }
    }

    void syncUserAndOrders()

    const pollInterval = window.setInterval(() => {
      void syncUserAndOrders()
    }, 20000)

    let channel: ReturnType<typeof supabase.channel> | null = null
    try {
      channel = supabase
        .channel('header-realtime-tracking')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'chakho_orders' }, () => {
          void syncUserAndOrders()
        })
        .subscribe()
    } catch {
      // Ignore realtime connection issues
    }

    let unsubscribeAuth = () => {}
    try {
      const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
        const u = session?.user ?? null
        setCartUser(u?.id ?? null)
        setIsLoggedIn(Boolean(u))
        setInitial(getInitialLetter(u?.user_metadata?.full_name, u?.email))
        void syncUserAndOrders()
      })
      unsubscribeAuth = () => listener.subscription.unsubscribe()
    } catch {
      // Ignore auth listener error
    }

    return () => {
      window.clearInterval(pollInterval)
      window.removeEventListener('chakho-avatar-change', onAvatarChange)
      if (channel) {
        try {
          void supabase.removeChannel(channel)
        } catch {
          // Ignore cleanup error
        }
      }
      unsubscribeAuth()
    }
  }, [pathname, setCartUser])

  const handleProfileClick = () => {
    if (isLoggedIn) {
      router.push('/profile')
    } else {
      router.push('/login')
    }
  }

  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-neutral-950/95 backdrop-blur border-b border-gray-100 dark:border-neutral-800">
      <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-black flex items-center justify-center">
            <UtensilsCrossed className="w-5 h-5 text-amber-400" />
          </div>
          <div className="leading-tight">
            <div className="font-extrabold text-base text-gray-900 dark:text-white">
              ✦ Chakho
            </div>
            <div className="text-[10px] font-semibold tracking-wider text-amber-600 uppercase">
              Chakho Kitchens
            </div>
          </div>
        </Link>

        <div className="flex items-center gap-2">
          {!pathname.startsWith('/customer') && (
            <Link
              href="/cart"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 text-gray-900 dark:text-white text-xs font-bold transition"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Cart</span>
              {cartCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 text-[11px] rounded-full bg-black dark:bg-amber-400 text-white dark:text-black">
                  {cartCount}
                </span>
              )}
            </Link>
          )}

          <Link
            href="/orders"
            aria-label="Live Order Tracking"
            title={hasActiveOrder ? 'Live Order Tracking Active' : 'Orders'}
            className={`relative inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition ${
              hasActiveOrder
                ? 'bg-emerald-500 border-emerald-400 text-white shadow-[0_0_16px_rgba(16,185,129,0.75)]'
                : 'border-gray-200 dark:border-neutral-700 hover:bg-gray-50 dark:hover:bg-neutral-800 text-gray-700 dark:text-neutral-200'
            }`}
          >
            <span className="relative flex h-2.5 w-2.5">
              {hasActiveOrder && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-85" />
              )}
              <span
                className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                  hasActiveOrder ? 'bg-white' : 'bg-emerald-500/50'
                }`}
              />
            </span>
            <ClipboardList className="w-4 h-4" />
            <span className="hidden sm:inline">Orders</span>
          </Link>

          <button
            type="button"
            onClick={handleProfileClick}
            aria-label={isLoggedIn ? 'Account & Profile' : 'Sign In'}
            title={isLoggedIn ? 'Account & Profile' : 'Sign In'}
            className="w-9 h-9 rounded-full bg-black dark:bg-amber-400 text-amber-400 dark:text-black font-extrabold text-xs flex items-center justify-center overflow-hidden border border-gray-200 dark:border-neutral-700 shadow-sm hover:opacity-90 transition shrink-0"
          >
            {avatarUrl ? (
              <img src={avatarUrl} alt="Profile" className="w-full h-full object-cover" />
            ) : (
              <span>{initial}</span>
            )}
          </button>
        </div>
      </div>
    </header>
  )
}
