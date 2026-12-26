'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { createBrowserClient } from '@supabase/ssr'

type OrderItem = {
  id?: string
  item_id?: string
  name?: string
  title?: string
  item_name?: string
  quantity?: number | string
  qty?: number | string
  price?: number | string
  total?: number | string
}

type Order = {
  id: string
  order_code?: string
  status?: string
  payment_status?: string
  payment_method?: string
  total_amount?: number | string
  item_total?: number | string
  delivery_fee?: number | string
  items?: OrderItem[] | string
  delivery_address?: string | Record<string, any>
  pincode?: string
  created_at?: string
  updated_at?: string
  delivered_at?: string
}

type TimelineEvent = {
  event_type: string
  created_at: string
  from?: string | null
  to?: string | null
}

type PaymentAttempt = {
  attempt_number: number
  payment_method?: string
  amount?: number | string
  currency?: string
  status?: string
  created_at?: string
  authorized_at?: string | null
  captured_at?: string | null
  failed_at?: string | null
}

type DetailResponse = {
  success: boolean
  order: Order
  payment_attempts: PaymentAttempt[]
  timeline: TimelineEvent[]
}

const money = (value: unknown) =>
  `₹${Number(value || 0).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
  })}`

const dateText = (value?: string | null) => {
  if (!value) return 'Not available'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Not available'
  return date.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

const getItems = (value: Order['items']): OrderItem[] => {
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

const getAddress = (value: Order['delivery_address'], pincode?: string) => {
  if (!value) return pincode || 'Delivery address unavailable'
  if (typeof value === 'string') {
    return [value, pincode].filter(Boolean).join(', ')
  }
  return [
    value.addressLine1,
    value.address_line1,
    value.address,
    value.landmark,
    value.city,
    value.state,
    value.pincode || pincode,
  ].filter(Boolean).join(', ') || 'Delivery address unavailable'
}

const statusText = (status?: string) =>
  String(status || 'PROCESSING').toUpperCase().replaceAll('_', ' ')

const paymentText = (status?: string) =>
  String(status || 'PENDING').toUpperCase().replaceAll('_', ' ')

export default function OrderDetailPage() {
  const params = useParams<{ id: string }>()
  const orderId = params.id

  const [detail, setDetail] = useState<DetailResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [loginRequired, setLoginRequired] = useState(false)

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

  const loadOrder = useCallback(async () => {
    setRefreshing(true)
    setError('')
    setLoginRequired(false)

    try {
      if (!supabase) {
        throw new Error('Supabase configuration is missing.')
      }

      const { data, error: authError } = await supabase.auth.getSession()
      if (authError) throw authError

      const token = data.session?.access_token

      if (!token) {
        setLoginRequired(true)
        throw new Error('Please log in to view this order.')
      }

      const response = await fetch(
        `/api/orders/${encodeURIComponent(orderId)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          cache: 'no-store',
        },
      )

      const result = await response.json().catch(() => ({}))

      if (!response.ok) {
        throw new Error(
          result.error || result.message || 'Unable to load this order.',
        )
      }

      if (!result.order || result.success !== true) {
        throw new Error('Order details were not returned by the server.')
      }

      setDetail(result as DetailResponse)
    } catch (err: any) {
      setDetail(null)
      setError(err?.message || 'Something went wrong. Please try again.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [supabase, orderId])

  useEffect(() => {
    loadOrder()
  }, [loadOrder])

  const order = detail?.order
  const items = getItems(order?.items)
  const status = statusText(order?.status)
  const payment = paymentText(order?.payment_status)
  const paid = payment === 'PAID'
  const cancelled = status === 'CANCELLED'

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-3xl px-4 py-7 sm:px-6">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold tracking-widest text-orange-400">
              CHAKHO
            </p>
            <h1 className="mt-1 text-2xl font-bold sm:text-3xl">
              Order Details
            </h1>
          </div>
          <Link
            href="/orders"
            className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold hover:bg-slate-900"
          >
            ← My Orders
          </Link>
        </header>

        {loading ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-10 text-center text-slate-400">
            Loading order details…
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-6">
            <h2 className="text-lg font-bold text-amber-200">
              Unable to load order
            </h2>
            <p className="mt-2 text-sm text-amber-100">{error}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              {loginRequired ? (
                <Link
                  href="/login"
                  className="rounded-xl bg-orange-500 px-4 py-2 text-sm font-bold text-white"
                >
                  Go to login
                </Link>
              ) : (
                <button
                  onClick={loadOrder}
                  disabled={refreshing}
                  className="rounded-xl bg-orange-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                >
                  {refreshing ? 'Retrying…' : 'Try again'}
                </button>
              )}
              <Link
                href="/orders"
                className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold"
              >
                Back to orders
              </Link>
            </div>
          </div>
        ) : order ? (
          <div className="space-y-5">
            <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <p className="text-xs font-bold tracking-wider text-orange-400">
                ORDER {order.order_code || order.id}
              </p>
              <p className="mt-2 text-sm text-slate-400">
                Placed on {dateText(order.created_at)}
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                <span className="rounded-full bg-blue-900/60 px-3 py-1 text-xs font-bold text-blue-200">
                  {status}
                </span>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold ${
                    paid
                      ? 'bg-emerald-900/60 text-emerald-300'
                      : 'bg-amber-900/60 text-amber-300'
                  }`}
                >
                  Payment: {payment}
                </span>
              </div>

              <p className="mt-4 text-sm leading-6 text-slate-300">
                {cancelled
                  ? 'This order has been cancelled.'
                  : paid
                    ? 'Payment has been verified for this order.'
                    : 'Payment is not yet confirmed. This order must not be treated as paid until verification is complete.'}
              </p>
            </section>

            <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <h2 className="text-lg font-bold">Items ordered</h2>
              {items.length ? (
                <div className="mt-4 space-y-3">
                  {items.map((item, index) => {
                    const quantity = Number(item.quantity || item.qty || 1)
                    const price = Number(item.price || 0)
                    const lineTotal =
                      item.total !== undefined && item.total !== null
                        ? Number(item.total)
                        : price * quantity

                    return (
                      <div
                        key={item.id || item.item_id || index}
                        className="flex justify-between gap-4 border-b border-slate-800 pb-3 text-sm"
                      >
                        <div>
                          <p className="font-semibold text-slate-200">
                            {item.name || item.title || item.item_name || 'Food item'}
                          </p>
                          <p className="mt-1 text-xs text-slate-400">
                            {money(price)} × {quantity}
                          </p>
                        </div>
                        <p className="font-semibold">{money(lineTotal)}</p>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-400">
                  Item details are unavailable.
                </p>
              )}

              <div className="mt-5 space-y-2 text-sm">
                <div className="flex justify-between gap-3 text-slate-400">
                  <span>Items total</span>
                  <span>{money(order.item_total)}</span>
                </div>
                <div className="flex justify-between gap-3 text-slate-400">
                  <span>Delivery fee</span>
                  <span>{money(order.delivery_fee)}</span>
                </div>
                <div className="flex justify-between gap-3 border-t border-slate-700 pt-3 text-base font-bold">
                  <span>Order total</span>
                  <span className="text-orange-400">
                    {money(order.total_amount)}
                  </span>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <h2 className="text-lg font-bold">Delivery details</h2>
              <p className="mt-3 text-sm leading-6 text-slate-300">
                {getAddress(order.delivery_address, order.pincode)}
              </p>
              <p className="mt-4 text-sm text-slate-400">
                Payment method:{' '}
                <span className="font-semibold text-slate-200">
                  {String(order.payment_method || 'Not available').toUpperCase()}
                </span>
              </p>
              {order.delivered_at && (
                <p className="mt-2 text-sm text-slate-400">
                  Delivered on {dateText(order.delivered_at)}
                </p>
              )}
            </section>

            <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <h2 className="text-lg font-bold">Order status history</h2>
              {detail?.timeline?.length ? (
                <div className="mt-4 space-y-4">
                  {detail.timeline.map((event, index) => (
                    <div
                      key={`${event.event_type}-${event.created_at}-${index}`}
                      className="flex gap-3"
                    >
                      <div className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-orange-400" />
                      <div>
                        <p className="text-sm font-semibold">
                          {event.to
                            ? statusText(event.to)
                            : event.event_type.replaceAll('_', ' ')}
                        </p>
                        {event.from && (
                          <p className="mt-1 text-xs text-slate-400">
                            From {statusText(event.from)}
                          </p>
                        )}
                        <p className="mt-1 text-xs text-slate-500">
                          {dateText(event.created_at)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-400">
                  No status updates are available yet.
                </p>
              )}
            </section>

            {detail?.payment_attempts?.length ? (
              <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <h2 className="text-lg font-bold">Payment attempts</h2>
                <div className="mt-4 space-y-3">
                  {detail.payment_attempts.map((attempt) => (
                    <div
                      key={attempt.attempt_number}
                      className="rounded-xl border border-slate-800 p-3"
                    >
                      <div className="flex flex-wrap justify-between gap-2 text-sm">
                        <span className="font-semibold">
                          Attempt {attempt.attempt_number}
                        </span>
                        <span className="text-slate-300">
                          {String(attempt.status || 'UNKNOWN').replaceAll('_', ' ')}
                        </span>
                      </div>
                      <p className="mt-2 text-sm text-slate-400">
                        {money(attempt.amount)} {attempt.currency || 'INR'}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {dateText(attempt.created_at)}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            <div className="flex flex-wrap gap-3">
              <button
                onClick={loadOrder}
                disabled={refreshing}
                className="rounded-xl border border-slate-700 px-4 py-3 text-sm font-semibold hover:bg-slate-900 disabled:opacity-50"
              >
                {refreshing ? 'Refreshing…' : '↻ Refresh details'}
              </button>
              <Link
                href="/orders"
                className="rounded-xl bg-orange-500 px-4 py-3 text-sm font-bold text-white hover:bg-orange-400"
              >
                Back to My Orders
              </Link>
            </div>
          </div>
        ) : null}
      </div>
    </main>
  )
}
