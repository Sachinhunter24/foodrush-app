'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { ShoppingBag, ClipboardList, UtensilsCrossed } from 'lucide-react'
import { createClient } from '../../lib/supabase/client'
import {
  applyThemeMode,
  getInitialLetter,
  getStoredAvatar,
  getStoredThemeMode,
} from '../lib/themeEngine'

const supabase = createClient()
const ACTIVE_STATUSES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'RIDER_ASSIGNED',
  'OUT_FOR_DELIVERY',
  'ON_THE_WAY',
  'PICKED_UP',
]

export default function Header() {
  const pathname = usePathname()
  const router = useRouter()
  const [cartCount, setCartCount] = useState(0)
  const [hasActiveOrder, setHasActiveOrder] = useState(false)
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [initial, setInitial] = useState('U')
  const [avatarUrl, setAvatarUrl] = useState('')

  useEffect(() => {
    applyThemeMode(getStoredThemeMode())
    setAvatarUrl(getStoredAvatar())

    const onAvatarChange = () => setAvatarUrl(getStoredAvatar())
    window.addEventListener('foodrush-avatar-change', onAvatarChange)

    const updateCart = () => {
      try {
        const raw = localStorage.getItem('foodrush_cart') || '[]'
        const items = JSON.parse(raw)
        const total = Array.isArray(items)
          ? items.reduce((sum: number, item: { quantity?: number }) => sum + (item.quantity || 1), 0)
          : 0
        setCartCount(total)
      } catch {
        setCartCount(0)
      }
    }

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

        const { data: orders } = await supabase
          .from('orders')
          .select('id, status')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(5)

        const active = Array.isArray(orders)
          ? orders.some(o => {
              const st = String(o.status || '').toUpperCase()
              return (
                st !== 'DELIVERED' &&
                st !== 'CANCELLED' &&
                (ACTIVE_STATUSES.includes(st) || Boolean(st))
              )
            })
          : false

        setHasActiveOrder(active)
      } catch {
        // Silent fallback on transient fetch/network error
      }
    }

    updateCart()
    void syncUserAndOrders()

    const pollInterval = window.setInterval(() => {
      void syncUserAndOrders()
    }, 20000)

    window.addEventListener('storage', updateCart)
    window.addEventListener('cart-updated', updateCart)

    let channel: ReturnType<typeof supabase.channel> | null = null
    try {
      channel = supabase
        .channel('header-realtime-tracking')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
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
      window.removeEventListener('foodrush-avatar-change', onAvatarChange)
      window.removeEventListener('storage', updateCart)
      window.removeEventListener('cart-updated', updateCart)
      if (channel) {
        try {
          void supabase.removeChannel(channel)
        } catch {
          // Ignore cleanup error
        }
      }
      unsubscribeAuth()
    }
  }, [pathname])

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
              Masala Junction
            </div>
            <div className="text-[10px] font-semibold tracking-wider text-amber-600 uppercase">
              FoodRush Kitchens
            </div>
          </div>
        </Link>

        <div className="flex items-center gap-2">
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
