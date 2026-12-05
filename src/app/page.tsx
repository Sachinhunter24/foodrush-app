'use client'

import { useEffect, useState } from 'react'
import { createClient } from '../../lib/supabase/client'
import { MenuItem, Restaurant } from '../../types/index'
import ProductCard from '../../components/ProductCard'
import { Search, Utensils, Sparkles, Clock, ShieldCheck, Store } from 'lucide-react'
import WhatsAppCheckoutBar, { type OrderLineItem } from '@/components/WhatsAppCheckoutBar'

const supabase = createClient()

const FALLBACK_RESTAURANT: Restaurant = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'masala-junction',
  name: 'Masala Junction',
  cuisine: 'South Indian',
  description: 'Fresh Idli, Dosa, Vada, Upma aur signature combos.',
  is_pure_veg: true,
  is_active: true,
  delivery_fee: 20,
  free_delivery_above: 99,
  prep_time_mins: 25,
}


const DEFAULT_FOOD_PHOTO =
  'https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=600&q=80'

function getMenuItemPhoto(item: any, customMap?: Record<string, string>): string {
  const key = String(item?.id ?? item?.name ?? '')
  if (customMap && key && customMap[key]) {
    return customMap[key]
  }
  const direct =
    item?.image_url ||
    item?.image ||
    item?.photo_url ||
    item?.photo ||
    item?.thumbnail_url ||
    item?.img_url
  if (typeof direct === 'string' && direct.trim().length > 0) {
    return direct.trim()
  }
  return DEFAULT_FOOD_PHOTO
}

export default function HomePage() {
  const [items, setItems] = useState<MenuItem[]>([])

  const [customPhotos, setCustomPhotos] = useState<Record<string, string>>({})
  const handleItemPhotoPick = (itemKey: string, file?: File) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomPhotos(prev => {
          const next = { ...prev, [itemKey]: reader.result as string }
          try {
            localStorage.setItem('chakho_item_photos_v1', JSON.stringify(next))
          } catch {}
          return next
        })
      }
    }
    reader.readAsDataURL(file)
  }

  const [waQtyMap, setWaQtyMap] = useState<Record<string, number>>({})
  const updateWaQty = (id: string, delta: number) => {
    setWaQtyMap(prev => {
      const next = Math.max(0, (prev[id] || 0) + delta)
      const copy = { ...prev }
      if (next === 0) delete copy[id]
      else copy[id] = next
      return copy
    })
  }
  const waSelectedItems: OrderLineItem[] = items
    .filter((it: any) => (waQtyMap[it.id] || 0) > 0)
    .map((it: any) => ({
      id: String(it.id),
      name: String(it.name || 'Item'),
      quantity: waQtyMap[it.id] || 0,
      price: Number(it.price ?? it.base_price ?? 0),
    }))
  const waBillAmount = waSelectedItems.reduce((s, x) => s + x.price * x.quantity, 0)
  const [restaurants, setRestaurants] = useState<Restaurant[]>([FALLBACK_RESTAURANT])
  const [selectedRestaurant, setSelectedRestaurant] = useState<string>('all')
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'single' | 'combo'>('all')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const loadMenu = async () => {
      try {
      const [{ data: restData }, { data: menuData }] = await Promise.all([
        supabase.from('restaurants').select('*').eq('is_active', true).order('created_at', { ascending: true }),
        supabase.from('menu_items').select('*, restaurants(*)').order('sort_order', { ascending: true }),
      ])

      const activeRestaurants =
        restData && restData.length > 0 ? (restData as Restaurant[]) : [FALLBACK_RESTAURANT]

      setRestaurants(activeRestaurants)
      setItems((menuData as MenuItem[]) || [])
      } catch (e) {
        console.error(e)
      } finally {
        setLoading(false)
      }
    }

    loadMenu()

    const channel = supabase
      .channel('public-menu-and-restaurants')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'menu_items' },
        () => {
          loadMenu()
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'restaurants' },
        () => {
          loadMenu()
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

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
              Masala Junction • Multi-Brand Food Delivery
            </span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-black leading-tight mb-4">
            Masala Junction —{' '}
            <span className="text-amber-400">Garam South Indian &amp; Combos.</span>
          </h1>

          <p className="text-white/75 text-sm sm:text-base mb-6 max-w-xl">
            Fresh Idli, crispy Vada, Upma, Masala Dosa aur combos ₹60 se shuru. Aage aane wale har naye restaurant ka menu yahan alag se show hoga.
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
                      <h2 className="text-2xl font-black text-gray-900">{rest.name}</h2>
                      <p className="text-xs sm:text-sm text-gray-500">
                        {rest.cuisine} • {rest.prep_time_mins} mins • Delivery ₹{rest.delivery_fee} (Free above ₹{rest.free_delivery_above})
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold px-3 py-1 rounded-full bg-gray-100 text-gray-700">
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
    
      <section id="whatsapp-order-box" className="max-w-5xl mx-auto px-4 py-10 space-y-4">
        <div className="bg-white rounded-3xl border border-gray-200 p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-gray-900">Quick Quantity Selector (WhatsApp Order)</h2>
            <span className="text-sm font-black text-gray-900">Bill: ₹{waBillAmount}</span>
          </div>
          <div className="divide-y divide-gray-100 max-h-72 overflow-y-auto">
            {items.map((it: any) => {
              const q = waQtyMap[it.id] || 0
              const p = Number(it.price ?? it.base_price ?? 0)
              return (
                <div key={String(it.id)} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="mb-1.5 flex items-center gap-2.5">
                    <img
                      data-chakho-item-photo="true"
                      src={getMenuItemPhoto(it, customPhotos)}
                      alt={String(it.name || 'Food item')}
                      className="w-14 h-14 rounded-xl object-cover border border-gray-200 shrink-0"
                    />
                    <label className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-1 rounded-lg cursor-pointer shrink-0">
                      <span>Photo</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={e => handleItemPhotoPick(String(it.id ?? it.name ?? ''), e.target.files?.[0])}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <p className="text-xs font-extrabold text-gray-900 truncate">{it.name}</p>
                    <p className="text-[11px] font-semibold text-gray-500">₹{p}</p>
                  </div>
                  <div className="inline-flex items-center gap-2 bg-gray-100 rounded-xl px-2.5 py-1">
                    <button type="button" onClick={() => updateWaQty(String(it.id), -1)} className="font-black text-sm px-1">-</button>
                    <span className="text-xs font-extrabold">{q}</span>
                    <button type="button" onClick={() => updateWaQty(String(it.id), 1)} className="font-black text-sm px-1">+</button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
        <WhatsAppCheckoutBar
          ownerWhatsAppNumber="918252568062"
          items={waSelectedItems}
          billAmount={waBillAmount}
        />
      </section>
</div>
  )
}