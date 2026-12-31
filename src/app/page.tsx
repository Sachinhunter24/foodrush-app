'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useCartStore } from '../../lib/cartStore'
import { createClient } from '../../lib/supabase/client'
import { MenuItem, Restaurant } from '../../types/index'
import ProductCard from '../../components/ProductCard'
import { Search, Utensils, Sparkles, Clock, ShieldCheck, Store } from 'lucide-react'

const supabase = createClient()

const FALLBACK_RESTAURANT: Restaurant = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'masala-junction',
  name: 'Masala Junction',
  cuisine: 'South Indian',
  description: 'Fresh Idli, Dosa, Vada, Upma aur signature combos.',
  is_pure_veg: true,
  is_active: true,
  delivery_fee: 30,
  free_delivery_above: 99,
  prep_time_mins: 25,
}

export default function HomePage() {
  const router = useRouter()
  const cartItems = useCartStore((state) => state.items)
  const setCartUser = useCartStore((state) => state.setCartUser)
  const cartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0)
  const cartTotal = cartItems.reduce(
    (sum, item) => sum + Number(item.product.price) * item.quantity,
    0
  )
  const [items, setItems] = useState<MenuItem[]>([])
  const [restaurants, setRestaurants] = useState<Restaurant[]>([FALLBACK_RESTAURANT])
  const [selectedRestaurant, setSelectedRestaurant] = useState<string>('all')
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'single' | 'combo'>('all')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [menuError, setMenuError] = useState('')
  const [menuRetry, setMenuRetry] = useState(0)
  const syncMenuItems = useCartStore((state) => state.syncMenuItems)

  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (active) setCartUser(data.session?.user?.id ?? null)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (active) setCartUser(session?.user?.id ?? null)
      }
    )
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [setCartUser])

  useEffect(() => {
    let active = true

    const loadMenu = async () => {
      setLoading(true)
      setMenuError('')
      try {
        const [restaurantsResult, menuResult] = await Promise.all([
          supabase.from('restaurants').select('*').eq('is_active', true).order('created_at', { ascending: true }),
          supabase.from('menu_items').select('*, restaurants(*)').order('sort_order', { ascending: true }),
        ])

        if (restaurantsResult.error) throw restaurantsResult.error
        if (menuResult.error) throw menuResult.error

        if (!active) return

        const activeRestaurants = restaurantsResult.data?.length
          ? restaurantsResult.data as Restaurant[]
          : [FALLBACK_RESTAURANT]
        const menu = (menuResult.data || []) as MenuItem[]

        setRestaurants(activeRestaurants)
        setItems(menu)
        syncMenuItems(menu)
      } catch (error) {
        console.error('Menu load failed:', error)
        if (active) setMenuError('Menu abhi load nahi ho pa raha. Internet check karke dobara try karein.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadMenu()

    const channel = supabase
      .channel('public-menu-and-restaurants')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_items' }, () => {
        void loadMenu()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'restaurants' }, () => {
        void loadMenu()
      })
      .subscribe()

    return () => {
      active = false
      supabase.removeChannel(channel)
    }
  }, [menuRetry, syncMenuItems])

  const visibleRestaurants =
    selectedRestaurant === 'all'
      ? restaurants
      : restaurants.filter(r => r.id === selectedRestaurant)

  const getRestaurantItems = (restaurantId: string) =>
    items.filter(item => {
      const matchRest = item.restaurant_id === restaurantId
      const matchType =
        selectedFilter === 'all' ||
        (selectedFilter === 'single' && item.item_type === 'single') ||
        (selectedFilter === 'combo' && (item.item_type === 'combo' || item.item_type === 'thali'))
      const matchSearch =
        !search.trim() ||
        item.name.toLowerCase().includes(search.toLowerCase()) ||
        (item.description || '').toLowerCase().includes(search.toLowerCase())
      return matchRest && matchType && matchSearch
    })

  const totalMatchingItems = visibleRestaurants.reduce(
    (sum, r) => sum + getRestaurantItems(r.id).length,
    0
  )

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
      {/* Hero Banner */}
      <div className="relative bg-gradient-to-br from-stone-950 via-neutral-900 to-stone-900 rounded-3xl p-7 sm:p-11 mb-8 overflow-hidden text-white">
        <div className="relative z-10 max-w-2xl">
          <div className="inline-flex items-center gap-2 bg-white/10 rounded-full px-4 py-1.5 mb-5">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span className="text-xs sm:text-sm font-medium text-white/90">
              Chakho • Handpicked Kitchens, Delivered Warm
            </span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-black leading-tight mb-4">
            Chakho — {' '}
            <span className="text-amber-400">Garam South Indian &amp; Combos.</span>
          </h1>

          <p className="text-white/75 text-sm sm:text-base mb-6 max-w-xl">
            Thoughtfully prepared meals from trusted kitchens, brought straight to your doorstep.
          </p>

          <div className="flex flex-wrap gap-5 text-xs sm:text-sm text-white/75">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-400" />
              <span>25–35 min delivery</span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Pure Veg Kitchen</span>
            </div>
          </div>
        </div>
      </div>

      {/* Restaurant Quick Jump / Filter Pills */}
      <div className="flex gap-2 overflow-x-auto pb-3 mb-4">
        <button
          type="button"
          onClick={() => setSelectedRestaurant('all')}
          className={`px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap transition ${
            selectedRestaurant === 'all'
              ? 'bg-amber-500 text-black'
              : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
          }`}
        >
          All Restaurants ({restaurants.length})
        </button>
        {restaurants.map(rest => (
          <button
            key={rest.id}
            type="button"
            onClick={() => setSelectedRestaurant(rest.id)}
            className={`px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap transition ${
              selectedRestaurant === rest.id
                ? 'bg-amber-500 text-black'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            {rest.name}
          </button>
        ))}
      </div>

      {/* Search + Category Pills */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-10">
        <div className="relative w-full md:max-w-sm">
          <Search className="w-4 h-4 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search idli, dosa, vada, upma, thali..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-gray-200 rounded-full text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-black"
          />
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {[
            { id: 'all', label: 'All Food' },
            { id: 'single', label: 'Singles' },
            { id: 'combo', label: 'Combos & Thali' },
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSelectedFilter(tab.id as 'all' | 'single' | 'combo')}
              className={`px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap transition ${
                selectedFilter === tab.id
                  ? 'bg-black text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Restaurant-wise Grouped Sections: Restaurant Name on Top -> Its Items Below */}
      {loading ? (
        <div className="space-y-8">
          <div className="h-8 w-56 bg-gray-100 rounded-xl animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="bg-gray-100 rounded-3xl h-72 animate-pulse" />
            ))}
          </div>
        </div>
      ) : menuError ? (
        <div role="alert" className="rounded-3xl border border-red-200 bg-red-50 px-6 py-12 text-center">
          <p className="font-semibold text-red-800">{menuError}</p>
          <button
            type="button"
            onClick={() => setMenuRetry(value => value + 1)}
            className="mt-4 rounded-xl bg-black px-5 py-2.5 text-sm font-semibold text-white"
          >
            Retry menu
          </button>
        </div>
      ) : totalMatchingItems === 0 ? (
        <div className="text-center py-16 bg-gray-50 rounded-3xl border border-gray-100">
          <Utensils className="w-8 h-8 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 text-sm">Koi item nahi mila. Search ya filter change karke dekho.</p>
        </div>
      ) : (
        <div className="space-y-12">
          {visibleRestaurants.map(rest => {
            const restItems = getRestaurantItems(rest.id)
            if (restItems.length === 0) return null

            return (
              <section key={rest.id} className="space-y-5">
                {/* Restaurant Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-gray-200">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center">
                      <Store className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-2xl font-black text-gray-900 dark:text-white">{rest.name}</h2>
                      <p className="text-xs sm:text-sm text-gray-500 dark:text-neutral-300">
                        {rest.cuisine} • {rest.prep_time_mins} mins • Delivery ₹30
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold px-3 py-1 rounded-full bg-gray-100 text-gray-700 dark:bg-neutral-800 dark:text-neutral-100">
                    {restItems.length} items
                  </span>
                </div>

                {/* Restaurant's Food Items */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {restItems.map(item => (
                    <ProductCard key={item.id} product={item} />
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      )}
    
      {cartCount > 0 && (
        <div
          id="chakho-floating-cart-bar"
          style={{
            display: 'flex',
            position: 'fixed',
            bottom: '16px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 9999,
            width: '92%',
            maxWidth: '420px',
            backgroundColor: '#0a0a0a',
            color: '#ffffff',
            border: '1px solid #f59e0b',
            borderRadius: '16px',
            padding: '12px 16px',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            boxShadow: '0 12px 30px rgba(0,0,0,0.45)',
          }}
        >
          <div>
            <div style={{ fontSize: '10px', fontWeight: 800, letterSpacing: '0.08em', color: '#fbbf24' }}>
              ✦ CHAKHO CART
            </div>
            <div id="chakho-cart-summary-text" style={{ fontSize: '13px', fontWeight: 800, color: '#ffffff' }}>
              {cartCount} {cartCount === 1 ? 'item' : 'items'} • Item subtotal ₹{cartTotal.toFixed(2)} • Delivery ₹30 extra
            </div>
          </div>
          <button
            type="button"
            onClick={() => router.push('/cart')}
            style={{
              backgroundColor: '#f59e0b',
              color: '#0a0a0a',
              fontWeight: 900,
              fontSize: '12px',
              padding: '10px 16px',
              borderRadius: '12px',
              border: 'none',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            Go to Cart →
          </button>
        </div>
      )}

    </div>
  )
}
