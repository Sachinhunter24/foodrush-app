'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createBrowserClient } from '@supabase/ssr'

type Order = {
  id: string
  order_number?: string
  order_code?: string
  customer_name?: string
  grand_total?: number | string
  total_amount?: number | string
  payment_method?: string
  payment_status?: string
  order_status?: string
  status?: string
  created_at?: string
  updated_at?: string
  delivered_at?: string
  address?: any
  delivery_address?: any
  items?: any
  order_items?: any
  [key: string]: any
}

const money = (value: any) =>
  `₹${Number(value || 0).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
  })}`

const dateText = (value?: string) => {
  if (!value) return 'Date unavailable'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Date unavailable'
  return date.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

const orderStatus = (order: Order) =>
  String(order.order_status || order.status || 'PROCESSING').toUpperCase()

const paymentStatus = (order: Order) =>
  String(order.payment_status || 'PENDING').toUpperCase()

const getItems = (order: Order): any[] => {
  const value = order.items || order.order_items || []

  if (Array.isArray(value)) return value

  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }

  return []
}

const getAddress = (order: Order) => {
  const address = order.address || order.delivery_address

  if (!address) return 'Delivery address unavailable'
  if (typeof address === 'string') return address

  return [
    address.addressLine1,
    address.address_line1,
    address.address,
    address.landmark,
    address.city,
    address.state,
    address.pincode,
  ].filter(Boolean).join(', ') || 'Delivery address unavailable'
}

function statusDescription(status: string) {
  if (status === 'DELIVERED') return 'Your order has been delivered.'
  if (status === 'CANCELLED') return 'This order has been cancelled.'
  if (status === 'PENDING_PAYMENT') return 'Waiting for payment verification.'
  if (status === 'CONFIRMED') return 'Your order has been confirmed.'
  if (status === 'PREPARING') return 'Your food is being prepared.'
  if (status === 'READY_FOR_PICKUP' || status === 'READY') return 'Your order is ready for pickup.'
  if (status === 'OUT_FOR_DELIVERY') return 'Your order is on its way.'
  return 'Your order is being processed.'
}

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [session, setSession] = useState<any>(null)

  const supabase = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

    if (!url || !key) return null

    try {
      return createBrowserClient(url, key)
    } catch {
      return null
    }
  }, [])

  const loadOrders = useCallback(async () => {
    setRefreshing(true)
    setError('')

    try {
      if (!supabase) {
        throw new Error('Supabase configuration is missing. Please configure your public environment variables.')
      }

      const { data, error: authError } = await supabase.auth.getSession()

      if (authError) throw authError

      const currentSession = data.session
      setSession(currentSession)

      if (!currentSession?.access_token) {
        setOrders([])
        throw new Error('Please log in to view your order history.')
      }

      const response = await fetch('/api/orders/list?scope=customer', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${currentSession.access_token}`,
          'Content-Type': 'application/json',
        },
        cache: 'no-store',
      })

      const result = await response.json().catch(() => ({}))

      if (!response.ok) {
        throw new Error(result.error || result.message || 'Unable to retrieve your orders.')
      }

      const rows = Array.isArray(result)
        ? result
        : Array.isArray(result.orders)
          ? result.orders
          : Array.isArray(result.data)
            ? result.data
            : Array.isArray(result.data?.orders)
              ? result.data.orders
              : []

      rows.sort((a: Order, b: Order) => {
        const active = (order: Order) => {
          const status = orderStatus(order)
          return status !== 'DELIVERED' && status !== 'CANCELLED'
        }
        if (active(a) !== active(b)) return active(a) ? -1 : 1
        return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
      })
      setOrders(rows)
    } catch (err: any) {
      setError(err?.message || 'Something went wrong while loading orders.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [supabase])

  useEffect(() => {
    loadOrders()
    const timer = window.setInterval(() => loadOrders(), 20000)
    return () => window.clearInterval(timer)
  }, [loadOrders])


  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-5xl px-4 py-7 sm:px-6">

        <header className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold tracking-widest text-orange-400">
              CHAKHO
            </p>
            <h1 className="mt-1 text-3xl font-bold">My Orders</h1>
            <p className="mt-1 text-sm text-slate-400">
              Your order history and delivery updates
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/track"
              className="rounded-xl border border-orange-500/50 px-4 py-2 text-sm font-semibold text-orange-400 hover:bg-orange-950/30"
            >
              Live tracking
            </Link>
            <button
              onClick={loadOrders}
              disabled={refreshing}
              className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold hover:bg-slate-900 disabled:opacity-50"
            >
              {refreshing ? 'Refreshing…' : '↻ Refresh'}
            </button>
            <Link
              href="/customer"
              className="rounded-xl bg-orange-500 px-4 py-2 text-sm font-bold text-white hover:bg-orange-400"
            >
              Order food
            </Link>
          </div>
        </header>

        {error && (
          <div className="mb-5 rounded-xl border border-amber-500/30 bg-amber-950/30 p-4 text-sm text-amber-200">
            {error}
            {!session && (
              <div className="mt-3">
                <Link href="/login" className="font-bold underline">
                  Go to login
                </Link>
              </div>
            )}
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-10 text-center text-slate-400">
            Loading your order history…
          </div>
        ) : !error && orders.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 px-5 py-12 text-center">
            <div className="text-4xl">🍽️</div>
            <h2 className="mt-4 text-xl font-bold">No orders yet</h2>
            <p className="mt-2 text-sm text-slate-400">
              Your placed orders will appear here.
            </p>
            <Link
              href="/customer"
              className="mt-5 inline-block rounded-xl bg-orange-500 px-5 py-3 font-bold text-white"
            >
              Explore menu
            </Link>
          </div>
        ) : (
          <section className="space-y-4">
            {orders.map((order) => {
              const status = orderStatus(order)
              const payment = paymentStatus(order)
              const items = getItems(order)
              const delivered = status === 'DELIVERED'
              const cancelled = status === 'CANCELLED'

              return (
                <article
                  key={order.id}
                  className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 p-4 sm:p-5">
                    <div>
                      <p className="text-xs font-bold tracking-wider text-orange-400">
                        ORDER {order.order_code || order.order_number || order.id}
                      </p>
                      <p className="mt-1 text-sm text-slate-400">
                        {dateText(order.created_at)}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <span className={`rounded-full px-3 py-1 text-xs font-bold ${
                        delivered
                          ? 'bg-emerald-900/60 text-emerald-300'
                          : cancelled
                            ? 'bg-red-900/60 text-red-300'
                            : 'bg-blue-900/60 text-blue-300'
                      }`}>
                        {status.replaceAll('_', ' ')}
                      </span>
                      <span className={`rounded-full px-3 py-1 text-xs font-bold ${
                        payment === 'PAID'
                          ? 'bg-emerald-900/60 text-emerald-300'
                          : 'bg-amber-900/60 text-amber-300'
                      }`}>
                        {payment}
                      </span>
                    </div>
                  </div>

                  <div className="grid gap-5 p-4 sm:grid-cols-2 sm:p-5">
                    <div>
                      <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                        Order summary
                      </p>

                      {items.length ? (
                        <div className="space-y-2">
                          {items.map((item, index) => (
                            <div
                              key={item.id || item.item_id || index}
                              className="flex justify-between gap-3 text-sm"
                            >
                              <span className="text-slate-300">
                                {item.name || item.title || item.item_name || 'Food item'}
                                {' '}× {item.quantity || item.qty || 1}
                              </span>
                              <span className="font-medium">
                                {money(
                                  item.total ??
                                  Number(item.price || 0) * Number(item.quantity || item.qty || 1)
                                )}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-sm text-slate-500">
                          Item details unavailable.
                        </p>
                      )}

                      <p className="mt-4 text-sm text-slate-400">
                        Payment method: {String(order.payment_method || 'Not available').toUpperCase()}
                      </p>
                    </div>

                    <div>
                      <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                        Delivery address
                      </p>
                      <p className="text-sm leading-6 text-slate-300">
                        {getAddress(order)}
                      </p>

                      <p className="mt-4 text-xs font-bold uppercase tracking-wider text-slate-500">
                        Order total
                      </p>
                      <p className="mt-1 text-2xl font-bold text-orange-400">
                        {money(order.grand_total ?? order.total_amount)}
                      </p>
                    </div>
                  </div>

                  <div className="border-t border-slate-800 bg-slate-950/50 p-4 sm:px-5">
                    <p className="text-sm font-semibold">
                      {statusDescription(status)}
                    </p>
                    {delivered && order.delivered_at && (
                      <p className="mt-1 text-xs text-slate-400">
                        Delivered on {dateText(order.delivered_at)}
                      </p>
                    )}
                    {payment !== 'PAID' && !cancelled && (
                      <p className="mt-2 text-xs text-amber-300">
                        Payment is not yet confirmed. Do not treat this order as paid until verification is complete.
                      </p>
                    )}
                    <div className="mt-4 border-t border-slate-800 pt-3">
                      <Link
                        href={`/orders/${order.id}`}
                        className="inline-flex items-center gap-2 text-sm font-bold text-orange-400 hover:text-orange-300"
                      >
                        View Order Details →
                      </Link>
                    </div>
                  </div>
                </article>
              )
            })}
          </section>
        )}

        <footer className="mt-8 flex flex-wrap justify-between gap-3 border-t border-slate-800 pt-5 text-xs text-slate-500">
          <span>Chakho • Customer order history</span>

        </footer>
      </div>
    </main>
  )
}
