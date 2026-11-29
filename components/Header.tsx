'use client'

import Link from 'next/link'
import { ShoppingCart, User, LogOut, ClipboardList, Utensils } from 'lucide-react'
import { useCartStore } from '../lib/cartStore'
import { createClient } from '../lib/supabase/client'
import { useEffect, useState } from 'react'
import { UserProfile } from '../types/index'
import { useRouter } from 'next/navigation'

const supabase = createClient()

export default function Header() {
  const { getTotalItems } = useCartStore()
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  useEffect(() => {
    let isMounted = true
    const loadProfile = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) {
          if (isMounted) { setProfile(null); setLoading(false) }
          return
        }
        const { data } = await supabase
          .from('profiles')
          .select('id, full_name, phone, email, role, assigned_restaurant_id')
          .eq('id', user.id)
          .single()
        if (isMounted) { setProfile((data as UserProfile) || null); setLoading(false) }
      } catch {
        if (isMounted) { setProfile(null); setLoading(false) }
      }
    }
    const timer = setTimeout(() => { if (isMounted) setLoading(false) }, 2000);
    loadProfile().finally(() => clearTimeout(timer))
    const { data: authListener } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!isMounted) return
      if (event === 'SIGNED_IN' && session?.user) {
        const { data } = await supabase
          .from('profiles')
          .select('id, full_name, phone, email, role, assigned_restaurant_id')
          .eq('id', session.user.id)
          .single()
        if (isMounted) setProfile((data as UserProfile) || null)
      } else if (event === 'SIGNED_OUT') {
        if (isMounted) setProfile(null)
      }
    })
    return () => { isMounted = false; authListener?.subscription.unsubscribe() }
  }, [])

  const handleLogout = async () => {
    await supabase.auth.signOut()
    setProfile(null)
    router.push('/')
    router.refresh()
  }

  const totalCount = getTotalItems()

  return (
    <header className="sticky top-0 z-50 w-full bg-white/90 backdrop-blur-md border-b border-black/5">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-18 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="w-9 h-9 bg-black rounded-xl flex items-center justify-center text-white">
            <Utensils className="w-4 h-4" />
          </div>
          <div className="flex flex-col">
            <span className="text-lg font-extrabold tracking-tight text-black leading-none">Masala Junction</span>
            <span className="text-[10px] font-medium text-amber-600 tracking-wider uppercase mt-0.5">FoodRush Kitchens</span>
          </div>
        </Link>
        <div className="flex items-center gap-3">
          <Link href="/cart" className="relative flex items-center gap-2 px-3.5 py-2 rounded-xl bg-black/5 hover:bg-black text-black hover:text-white transition">
            <ShoppingCart className="w-4 h-4" />
            <span className="text-sm font-semibold">Cart</span>
            {totalCount > 0 && (
              <span className="bg-amber-500 text-black text-[11px] font-extrabold px-2 py-0.5 rounded-full">{totalCount}</span>
            )}
          </Link>
          {loading ? (
            <div className="w-20 h-9 bg-gray-100 rounded-xl animate-pulse" />
          ) : profile ? (
            <div className="flex items-center gap-2 pl-2 border-l border-black/10">
              <Link href="/orders" className="flex items-center gap-1.5 px-3 py-2 rounded-xl hover:bg-black/5 text-sm font-medium text-black/80">
                <ClipboardList className="w-4 h-4" />
                <span className="hidden sm:inline">Orders</span>
              </Link>
              <span className="text-xs font-semibold text-black/70 hidden md:inline px-2">{profile.full_name?.split(' ')[0] || 'Account'}</span>
              <button type="button" onClick={handleLogout} className="p-2 rounded-xl text-black/50 hover:text-black hover:bg-black/5 transition" title="Logout">
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <Link href="/login" className="flex items-center gap-1.5 px-4 py-2 bg-black text-white rounded-xl text-sm font-semibold hover:bg-gray-800 transition">
              <User className="w-4 h-4" />
              Sign In
            </Link>
          )}
        </div>
      </div>
    </header>
  )
}
