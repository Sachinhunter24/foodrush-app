'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createBrowserClient } from '@supabase/ssr'
import { useRouter } from 'next/navigation'
import ChakhoLocationPicker from '@/components/foodrush-location-picker'
import { startChakhoCheckout } from '@/lib/checkout-client'
import { useCartStore } from '../../../lib/cartStore'

type MenuItem = {
  item_id: string
  name: string
  price: number
  available: boolean
}

type CartItem = MenuItem & { qty: number }

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void
      on: (event: string, handler: (response: any) => void) => void
    }
  }
}

function getSupabaseBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!url || !key) {
    throw new Error('Supabase URL or publishable key is missing. Configure the public Supabase environment variables.')
  }

  return createBrowserClient(url, key)
}

const money = (value: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(value)

export default function CustomerPage() {
  const router = useRouter()
  const setSharedCartUser = useCartStore((state) => state.setCartUser)
  const clearSharedCart = useCartStore((state) => state.clearCart)
  const [supabase] = useState(() => {
    if (typeof window === 'undefined') return null
    try {
      return getSupabaseBrowserClient()
    } catch {
      return null
    }
  })

  const [user, setUser] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [menu, setMenu] = useState<MenuItem[]>([])
  const [restaurantId, setRestaurantId] = useState('')
  const [restaurantDeliveryFee, setRestaurantDeliveryFee] = useState(20)
  const [freeDeliveryAbove, setFreeDeliveryAbove] = useState(99)
  const [cart, setCart] = useState<CartItem[]>([])
  const [cartOwnerId, setCartOwnerId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [address, setAddress] = useState('')
  const [pincode, setPincode] = useState('')
  const [latitude, setLatitude] = useState<number | null>(null)
  const [longitude, setLongitude] = useState<number | null>(null)

  const handleLocationChange = useCallback((lat: number | null, lng: number | null) => {
    setLatitude(lat)
    setLongitude(lng)
  }, [])

  const [payment, setPayment] = useState<'COD' | 'UPI'>('UPI')
  const [codEligible, setCodEligible] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [showCart, setShowCart] = useState(false)

  const loadMenu = useCallback(async () => {
    try {
      const response = await fetch('/api/menu', { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok || !result.success) {
        throw new Error(result.error || 'Could not load menu.')
      }
      if (!result.restaurant?.id) {
        throw new Error('Restaurant information is unavailable.')
      }
      setRestaurantId(result.restaurant.id)
      setRestaurantDeliveryFee(Number(result.restaurant.delivery_fee ?? 20))
      setFreeDeliveryAbove(Number(result.restaurant.free_delivery_above ?? 99))
      setMenu(result.items ?? [])
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Menu unavailable.')
    }
  }, [])

  useEffect(() => {
    let active = true

    async function init() {
      try {
        if (!supabase) {
          setMessage('Supabase configuration is missing. Please configure the public URL and publishable key.')
          setLoading(false)
          return
        }

        const { data } = await supabase.auth.getSession()
        if (!active) return
        setUser(data.session?.user ?? null)

        const { data: authListener } = supabase.auth.onAuthStateChange(
          (_event, session) => setUser(session?.user ?? null),
        )

        await loadMenu()
        setLoading(false)

        return () => authListener.subscription.unsubscribe()
      } catch {
        if (active) {
          setMessage('Unable to initialize customer account.')
          setLoading(false)
        }
      }
    }

    let unsubscribe: (() => void) | undefined
    init().then((cleanup) => { unsubscribe = cleanup })

    return () => {
      active = false
      unsubscribe?.()
    }
  }, [supabase, loadMenu])

  useEffect(() => {
    let active = true
    setName(String(user?.user_metadata?.full_name || ''))
    setPhone('')
    setAddress('')
    setPincode('')
    setLatitude(null)
    setLongitude(null)

    if (!user || !supabase) return () => { active = false }

    ;(async () => {
      try {
        const [{ data: sessionData }, { data: profile }] = await Promise.all([
          supabase.auth.getSession(),
          supabase.from('profiles').select('full_name, phone').eq('id', user.id).maybeSingle(),
        ])
        if (!active) return
        if (profile?.full_name) setName(profile.full_name)
        if (profile?.phone) setPhone(profile.phone)

        const token = sessionData.session?.access_token
        if (!token) return
        const response = await fetch('/api/customer/address', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        })
        const result = await response.json().catch(() => ({}))
        if (!active || !response.ok || !result.address) return
        setAddress(result.address.address_line || '')
        setPincode(result.address.pincode || '')
        setLatitude(result.address.latitude == null ? null : Number(result.address.latitude))
        setLongitude(result.address.longitude == null ? null : Number(result.address.longitude))
      } catch {
        // The customer can still enter a fresh delivery address.
      }
    })()

    return () => { active = false }
  }, [user?.id, supabase])

  useEffect(() => {
    let active = true
    setCodEligible(false)
    setPayment('UPI')
    if (!user || !supabase) return () => { active = false }

    ;(async () => {
      try {
        const { data } = await supabase.auth.getSession()
        const token = data.session?.access_token
        if (!token) return
        const response = await fetch('/api/orders/cod-eligibility', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        })
        const result = await response.json().catch(() => ({}))
        if (active && response.ok) setCodEligible(result.eligible === true)
      } catch {
        if (active) setCodEligible(false)
      }
    })()

    return () => { active = false }
  }, [user?.id, supabase])

  // Each authenticated customer gets an isolated browser cart.
  useEffect(() => {
    const userId = user?.id ? String(user.id) : null
    setCart([])
    setCartOwnerId(null)

    if (!userId) return

    const storageKey = `foodrush-customer-cart:${userId}`
    try {
      const saved = localStorage.getItem(storageKey)
      const parsed = saved ? JSON.parse(saved) : []
      setCart(Array.isArray(parsed) ? parsed : [])
    } catch {
      localStorage.removeItem(storageKey)
      setCart([])
    }
    setCartOwnerId(userId)
  }, [user?.id])

  useEffect(() => {
    const userId = user?.id ? String(user.id) : null
    if (!userId || cartOwnerId !== userId) return
    localStorage.setItem(
      `foodrush-customer-cart:${userId}`,
      JSON.stringify(cart),
    )
  }, [cart, cartOwnerId, user?.id])

  const categories = useMemo(() => {
    const values = [...new Set(menu.map((item) => {
      const first = item.name.trim().split(/\s+/)[0]
      return first || 'Menu'
    }))]
    return ['All', ...values]
  }, [menu])

  const filteredMenu = menu.filter((item) => {
    const matchesSearch = item.name.toLowerCase().includes(search.toLowerCase())
    const matchesCategory =
      category === 'All' || item.name.toLowerCase().startsWith(category.toLowerCase())
    return matchesSearch && matchesCategory
  })

  const totalQty = cart.reduce((sum, item) => sum + item.qty, 0)
  const subtotal = cart.reduce((sum, item) => sum + item.price * item.qty, 0)
  const deliveryFee = cart.length && subtotal < freeDeliveryAbove ? restaurantDeliveryFee : 0
  const grandTotal = subtotal + deliveryFee

  function addItem(item: MenuItem) {
    setCart((old) => {
      const found = old.find((entry) => entry.item_id === item.item_id)
      if (found) {
        return old.map((entry) =>
          entry.item_id === item.item_id
            ? { ...entry, qty: Math.min(20, entry.qty + 1) }
            : entry,
        )
      }
      return [...old, { ...item, qty: 1 }]
    })
    setMessage('')
  }

  function changeQty(id: string, delta: number) {
    setCart((old) =>
      old
        .map((item) =>
          item.item_id === id
            ? { ...item, qty: item.qty + delta }
            : item,
        )
        .filter((item) => item.qty > 0),
    )
  }

  async function authenticate() {
    if (!supabase) { setMessage('Supabase configuration is missing.'); return }
    setBusy(true)
    setMessage('')
    try {
      if (!email.trim() || password.length < 6) {
        throw new Error('Enter a valid email and password (minimum 6 characters).')
      }

      if (authMode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: name.trim() } },
        })
        if (error) throw error
        if (data.session) setUser(data.user)
        else setMessage('Account created. Check your email to confirm your account, then sign in.')
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (error) throw error
        setUser(data.user)
        setMessage('You are signed in.')
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Authentication failed.')
    } finally {
      setBusy(false)
    }
  }

  async function checkout() {
    if (!supabase) {
      window.alert("Login service unavailable. Please try again.");
      return;
    }
    if (!user) {
      window.alert("Please sign in before placing your order.");
      return;
    }
    if (!cart.length) {
      window.alert("Your cart is empty. Please add items first.");
      return;
    }
    if (!name.trim() || name.trim().length < 2) {
      window.alert("Please enter your name before placing the order.");
      return;
    }
    const cleanPhone = phone.replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      window.alert("Please enter a valid 10-digit mobile number.");
      return;
    }
    if (!address.trim() || !/^\d{6}$/.test(pincode.trim())) {
      window.alert("Please enter your complete delivery address and 6-digit PIN code.");
      return;
    }

    const checkoutLatitude = latitude;
    const checkoutLongitude = longitude;
    const validGps =
      typeof checkoutLatitude === "number" &&
      typeof checkoutLongitude === "number" &&
      Number.isFinite(checkoutLatitude) &&
      Number.isFinite(checkoutLongitude) &&
      checkoutLatitude >= -90 && checkoutLatitude <= 90 &&
      checkoutLongitude >= -180 && checkoutLongitude <= 180;

    if (!validGps) {
      window.alert("Please select your delivery location on the map or use Current GPS location.");
      return;
    }

    setBusy(true);
    setMessage("Preparing your order...");
    try {
      setMessage("Preparing your order...");

      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const userId = sessionData.session?.user?.id;

      if (!token || !userId || userId !== user.id) {
        throw new Error("Your session expired or account changed. Please sign in again.");
      }

      const addressListResponse = await fetch("/api/customer/address", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const addressListResult = await addressListResponse.json();

      if (!addressListResponse.ok) {
        throw new Error(addressListResult.error || "Could not load your saved addresses.");
      }

      const existingAddress = addressListResult.address;
      const addressPayload = {
        address_line: address.trim(),
        pincode: pincode.trim(),
        latitude: checkoutLatitude,
        longitude: checkoutLongitude,
      };

      const addressSaveResponse = await fetch("/api/customer/address", {
        method: existingAddress?.id ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(
          existingAddress?.id
            ? { id: existingAddress.id, ...addressPayload }
            : {
                ...addressPayload,
                tag: "Home",
                label: "Home",
                is_default: true,
              }
        ),
      });

      const addressSaveResult = await addressSaveResponse.json();
      const savedAddressId =
        addressSaveResult.address?.id || existingAddress?.id;

      if (!addressSaveResponse.ok || !savedAddressId) {
        throw new Error(
          addressSaveResult.error || "Could not save or verify delivery address."
        );
      }

      setMessage("Opening secure checkout...");

      const result = await startChakhoCheckout({
        restaurantId,
        addressId: savedAddressId,
        userId,
        accessToken: token,
        accountPhone: cleanPhone,
        customerName: name.trim(),
        deliveryAddress: address.trim(),
        pincode: pincode.trim(),
        paymentMethod: payment,
        items: cart.map((item) => ({
          id: item.item_id,
          name: item.name,
          price: item.price,
          qty: item.qty,
        })),
        lat: checkoutLatitude,
        lng: checkoutLongitude,
      });

      if (!result.ok) {
        setMessage(
          result.error || "Order could not be completed. Check your orders before retrying."
        );
        return;
      }

      setCart([]);
      window.localStorage.removeItem(`foodrush-customer-cart:${userId}`);
      setSharedCartUser(userId);
      clearSharedCart();
      setShowCart(false);
      if (payment === "UPI") setCodEligible(true);

      const confirmedOrderId = String(result.order?.id || "").trim();

      if (confirmedOrderId) {
        router.push(`/orders/${encodeURIComponent(confirmedOrderId)}`);
      } else {
        setMessage(
          "Order was created successfully, but its detail link is unavailable. Please check My Orders before taking any further action."
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Checkout failed.";
      setMessage(message);
      window.alert(message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <main className="min-h-screen grid place-items-center bg-orange-50 text-orange-900">Loading Chakho...</main>
  }

  return (
    <main className="min-h-screen bg-stone-50 text-stone-900">
      <header className="sticky top-0 z-30 border-b bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <a href="/customer" className="text-2xl font-black tracking-tight text-orange-600">Chakho<span className="text-stone-900">.</span></a>
          <div className="flex items-center gap-2">
            {user ? (
              <>
                <a href="/orders" className="hidden rounded-xl px-3 py-2 text-sm font-semibold hover:bg-stone-100 sm:block">My orders</a>
                <button onClick={async () => { if (supabase) await supabase.auth.signOut(); setCart([]); setCartOwnerId(null); setUser(null); setMessage('Signed out.') }} className="rounded-xl border px-3 py-2 text-sm font-semibold">Sign out</button>
              </>
            ) : (
              <a href="#account" className="rounded-xl border px-3 py-2 text-sm font-semibold">Sign in</a>
            )}
            <button onClick={() => setShowCart(!showCart)} className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white">
              Cart ({totalQty})
            </button>
          </div>
        </div>
      </header>

      <section className="bg-gradient-to-br from-orange-600 via-orange-500 to-amber-400 text-white">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-12 sm:grid-cols-2 sm:items-center sm:py-16">
          <div>
            <p className="mb-3 text-sm font-bold uppercase tracking-[0.2em] text-orange-100">Fresh food. Fast delivery.</p>
            <h1 className="text-4xl font-black leading-tight sm:text-6xl">Good food,<br />right to your door.</h1>
            <p className="mt-4 max-w-md text-orange-50">Explore the menu, choose your favourites and get them delivered to your doorstep.</p>
            <a href="#menu" className="mt-7 inline-flex rounded-xl bg-white px-5 py-3 font-bold text-orange-700 shadow-lg">Explore menu</a>
          </div>
          <div className="rounded-3xl border border-white/30 bg-white/15 p-7 backdrop-blur">
            <div className="text-6xl">🍽️</div>
            <p className="mt-4 text-2xl font-extrabold">Your next favourite meal is waiting.</p>
            <p className="mt-2 text-sm text-orange-50">Menu availability and delivery coverage are confirmed at checkout.</p>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-8">
        {message && (
          <div role="status" className="mb-5 rounded-2xl border border-orange-200 bg-orange-50 p-4 text-sm font-medium text-orange-900">
            {message}
          </div>
        )}

        {!user && (
          <section id="account" className="mb-8 rounded-3xl border bg-white p-5 shadow-sm sm:p-7">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-extrabold">Your Chakho account</h2>
                <p className="text-sm text-stone-500">Sign in to place and track your orders.</p>
              </div>
              <div className="flex rounded-xl bg-stone-100 p-1">
                <button onClick={() => setAuthMode('login')} className={`rounded-lg px-4 py-2 text-sm font-bold ${authMode === 'login' ? 'bg-white shadow' : ''}`}>Sign in</button>
                <button onClick={() => setAuthMode('signup')} className={`rounded-lg px-4 py-2 text-sm font-bold ${authMode === 'signup' ? 'bg-white shadow' : ''}`}>Create account</button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {authMode === 'signup' && <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your full name" className="rounded-xl border p-3 outline-none focus:border-orange-500" />}
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email address" className="rounded-xl border p-3 outline-none focus:border-orange-500" />
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (minimum 6 characters)" className="rounded-xl border p-3 outline-none focus:border-orange-500" />
              <button disabled={busy} onClick={authenticate} className="rounded-xl bg-stone-900 p-3 font-bold text-white disabled:opacity-50">
                {busy ? 'Please wait...' : authMode === 'login' ? 'Sign in' : 'Create account'}
              </button>
            </div>
          </section>
        )}

        <section id="menu">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm font-bold uppercase tracking-widest text-orange-600">Made fresh for you</p>
              <h2 className="mt-1 text-3xl font-black">Explore our menu</h2>
            </div>
            <button onClick={loadMenu} className="rounded-xl border bg-white px-4 py-2 text-sm font-bold">Refresh menu</button>
          </div>

          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search dishes..." className="mb-4 w-full rounded-2xl border bg-white p-4 outline-none focus:border-orange-500" />

          <div className="mb-5 flex gap-2 overflow-x-auto pb-2">
            {categories.map((value) => (
              <button key={value} onClick={() => setCategory(value)} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-bold ${category === value ? 'bg-orange-600 text-white' : 'border bg-white text-stone-700'}`}>{value}</button>
            ))}
          </div>

          {filteredMenu.length === 0 ? (
            <div className="rounded-3xl border border-dashed bg-white p-10 text-center">
              <div className="text-4xl">🥘</div>
              <h3 className="mt-3 font-bold">No menu items to show</h3>
              <p className="mt-1 text-sm text-stone-500">Menu items will appear here when they are added and made available.</p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredMenu.map((item) => {
                const qty = cart.find((entry) => entry.item_id === item.item_id)?.qty ?? 0
                return (
                  <article key={item.item_id} className="flex flex-col rounded-3xl border bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                    <div className="mb-4 grid h-32 place-items-center rounded-2xl bg-gradient-to-br from-orange-100 to-amber-50 text-5xl">🍛</div>
                    <div className="flex-1">
                      <h3 className="text-lg font-extrabold">{item.name}</h3>
                      <p className="mt-1 text-sm text-stone-500">Freshly prepared. Price confirmed at checkout.</p>
                    </div>
                    <div className="mt-5 flex items-center justify-between gap-3">
                      <span className="text-xl font-black">{money(Number(item.price))}</span>
                      <button onClick={() => addItem(item)} className="rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-orange-700">
                        {qty ? `Add more · ${qty}` : 'Add to cart'}
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>

        {showCart && (
          <section className="mt-10 rounded-3xl border bg-white p-5 shadow-sm sm:p-7">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-2xl font-black">Your cart</h2>
              <button onClick={() => setShowCart(false)} className="rounded-lg border px-3 py-2 text-sm font-bold">Close</button>
            </div>

            {!cart.length ? (
              <p className="rounded-xl bg-stone-50 p-5 text-center text-stone-500">Your cart is empty. Add something delicious!</p>
            ) : (
              <div className="space-y-3">
                {cart.map((item) => (
                  <div key={item.item_id} className="flex items-center justify-between gap-3 rounded-2xl bg-stone-50 p-3">
                    <div className="min-w-0">
                      <p className="truncate font-bold">{item.name}</p>
                      <p className="text-sm text-stone-500">{money(item.price)} each</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button onClick={() => changeQty(item.item_id, -1)} className="h-9 w-9 rounded-full border bg-white font-bold">−</button>
                      <span className="min-w-4 text-center font-bold">{item.qty}</span>
                      <button onClick={() => changeQty(item.item_id, 1)} className="h-9 w-9 rounded-full border bg-white font-bold">+</button>
                    </div>
                    <p className="min-w-20 text-rightfont-extrabold">{money(item.price * item.qty)}</p>
                  </div>
                ))}

                <div className="flex justify-between border-t pt-4 text-lg font-black">
                  <span>Subtotal</span><span>{money(subtotal)}</span>
                </div>
              </div>
            )}

            <div className="mt-7 border-t pt-6">
              <h3 className="mb-4 text-xl font-extrabold">Delivery details</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Customer name" className="rounded-xl border p-3" />
                <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10-digit mobile number"inputMode="numeric" className="rounded-xl border p-3" />
                <input value={pincode} onChange={(e) => {
                  setPincode(e.target.value)
                  setLatitude(null)
                  setLongitude(null)
                }} placeholder="6-digit delivery PIN code" inputMode="numeric" className="rounded-xl border p-3 sm:col-span-2" />
                <textarea value={address} onChange={(e) => setAddress(e.target.value)} placeholder="House/flat, street, area and landmark" rows={3} className="rounded-xl border p-3 sm:col-span-2" />
                <div className="sm:col-span-2">
                  <ChakhoLocationPicker
                    address={address}
                    pincode={pincode}
                    latitude={latitude}
                    longitude={longitude}
                    onAddressChange={setAddress}
                    onPincodeChange={setPincode}
                    onLocationChange={handleLocationChange}
                  />
                </div>
              </div>

              <h3 className="mb-3 mt-6 font-extrabold">Payment method</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <button type="button" disabled={!codEligible} onClick={() => setPayment('COD')} className={`rounded-2xl border p-4 text-left disabled:cursor-not-allowed disabled:opacity-50 ${payment === 'COD' ? 'border-orange-500 bg-orange-50 ring-1 ring-orange-500' : ''}`}>
                  <span className="block font-extrabold">Cash on delivery</span>
                  <span className="text-sm text-stone-500">{codEligible ? 'Pay when your order arrives' : 'Available after your first successful online order'}</span>
                </button>
                <button onClick={() => setPayment('UPI')} className={`rounded-2xl border p-4 text-left ${payment === 'UPI' ? 'border-orange-500 bg-orange-50 ring-1 ring-orange-500' : ''}`}>
                  <span className="block font-extrabold">UPI / Online payment</span>
                  <span className="text-sm text-stone-500">Secure Razorpay checkout</span>
                </button>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="space-y-1 text-sm text-stone-600">
                    <p>Items subtotal: {money(subtotal)}</p>
                    <p>Delivery fee: {money(deliveryFee)}</p>
                  </div>
                  <p className="mt-1 text-2xl font-black">Total: {money(grandTotal)}</p>
                </div>
                <button disabled={busy || !cart.length} onClick={checkout} className="rounded-xl bg-orange-600 px-7 py-4 font-extrabold text-white shadow-lg hover:bg-orange-700 disabled:opacity-50">
                  {busy ? 'Processing...' : payment === 'COD' ? 'Place COD order' : 'Continue to payment'}
                </button>
              </div>
            </div>
          </section>
        )}
      </div>

      <footer className="mt-12 border-t bg-white">   <div className="mx-auto flex max-w-6xl flex-col justify-between gap-2 px-4 py-7 text-sm text-stone-500 sm:flex-row">
          <span className="font-bold text-stone-800">Chakho</span>
          <span>Good food, delivered with care.</span>
          <a href="/orders" className="font-semibold text-orange-700">Track your orders</a>
        </div>
      </footer>

      {totalQty > 0 && !showCart && (
        <button onClick={() => setShowCart(true)} className="fixed bottom-5 right-5 z-40 rounded-2xl bg-stone-900 px-5 py-4 font-extrabold text-white shadow-2xl">
          View cart · {totalQty} · {money(subtotal)}
        </button>
      )}
    </main>
  )
}
