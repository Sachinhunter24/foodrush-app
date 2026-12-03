'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  CheckCircle2,
  ChefHat,
  Bike,
  PhoneCall,
  MessageSquare,
  Send,
  Navigation,
} from 'lucide-react'
import { createClient } from '../../../lib/supabase/client'

interface OrderItemSummary {
  id?: string
  name: string
  price: number
  quantity: number
}

interface AddressObject {
  lat?: number | null
  lng?: number | null
  area?: string | null
  road?: string | null
  upi_ref?: string | null
  full_address?: string | null
}

interface OrderRecord {
  id: string
  order_code?: string | null
  created_at: string
  status?: string | null
  kitchen_status?: string | null
  rider_status?: string | null
  items?: OrderItemSummary[] | null
  total_amount?: number | string | null
  payment_mode?: unknown
  delivery_address?: unknown
  delivery_area?: unknown
  rider_name?: unknown
  rider_phone?: unknown
  rider_origin?: unknown
}

interface OrderMessage {
  id: string
  order_id: string
  sender_role: string
  message: string
  created_at: string
}

const supabase = createClient()

function safeText(val: unknown, fallback = ''): string {
  if (val === null || val === undefined) return fallback
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    const str = String(val).trim()
    // Strip any raw lat/lng coordinate pairs if present in text
    return str.replace(/\(?\s*-?\d{1,2}\.\d{3,},\s*-?\d{1,3}\.\d{3,}\s*\)?/g, '').trim() || fallback
  }
  if (typeof val === 'object') {
    const obj = val as AddressObject & Record<string, unknown>
    for (const key of ['full_address', 'area', 'road', 'upi_ref']) {
      const candidate = obj[key]
      if (typeof candidate === 'string' && candidate.trim()) {
        return candidate.trim()
      }
    }
    try {
      const readable = Object.entries(obj)
        .filter(([k, v]) => !['lat', 'lng', 'latitude', 'longitude'].includes(k) && (typeof v === 'string' || typeof v === 'number'))
        .map(([, v]) => String(v).trim())
        .filter(Boolean)
      if (readable.length > 0) return readable.join(', ')
    } catch {
      return fallback
    }
  }
  return fallback
}

function getAreaLabel(addressText: string, areaField?: unknown): string {
  const explicitArea = safeText(areaField)
  if (explicitArea) return explicitArea
  const parts = addressText
    .split(',')
    .map(p => p.trim())
    .filter(Boolean)
  if (parts.length >= 2) return parts.slice(-2).join(', ')
  return addressText || 'Delivery Area'
}

export default function OrdersPage() {
  const [orders, setOrders] = useState<OrderRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [activeChatOrderId, setActiveChatOrderId] = useState<string | null>(null)
  const [messagesByOrder, setMessagesByOrder] = useState<Record<string, OrderMessage[]>>({})
  const [draftMessage, setDraftMessage] = useState('')
  const [sendingMsg, setSendingMsg] = useState(false)

  const fetchOrders = async () => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      setOrders([])
      setLoading(false)
      return
    }

    const { data } = await supabase
      .from('orders')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })

    if (Array.isArray(data)) {
      setOrders(data as OrderRecord[])
      if (data.length > 0 && !activeChatOrderId) {
        setActiveChatOrderId(data[0].id)
      }
    }
    setLoading(false)
  }

  const fetchMessages = async (orderId: string) => {
    const { data } = await supabase
      .from('order_messages')
      .select('*')
      .eq('order_id', orderId)
      .order('created_at', { ascending: true })

    if (Array.isArray(data)) {
      setMessagesByOrder(prev => ({ ...prev, [orderId]: data as OrderMessage[] }))
    }
  }

  useEffect(() => {
    fetchOrders()

    const orderChannel = supabase
      .channel('live-orders-tracker')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        fetchOrders()
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'order_messages' }, payload => {
        const msg = payload.new as OrderMessage
        if (msg?.order_id) {
          setMessagesByOrder(prev => ({
            ...prev,
            [msg.order_id]: [...(prev[msg.order_id] || []), msg],
          }))
        }
      })
      .subscribe()

    return () => {
      supabase.removeChannel(orderChannel)
    }
  }, [])

  useEffect(() => {
    if (activeChatOrderId) {
      fetchMessages(activeChatOrderId)
    }
  }, [activeChatOrderId])

  const handleSendMessage = async (orderId: string, e: React.FormEvent) => {
    e.preventDefault()
    if (!draftMessage.trim()) return
    setSendingMsg(true)

    const { data, error } = await supabase
      .from('order_messages')
      .insert({
        order_id: orderId,
        sender_role: 'CUSTOMER',
        message: draftMessage.trim(),
      })
      .select()
      .single()

    setSendingMsg(false)
    if (!error && data) {
      setMessagesByOrder(prev => ({
        ...prev,
        [orderId]: [...(prev[orderId] || []), data as OrderMessage],
      }))
      setDraftMessage('')
    }
  }

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 text-sm text-gray-500">
        Loading your orders...
      </div>
    )
  }

  if (orders.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-extrabold text-gray-900">No orders yet</h1>
        <p className="text-sm text-gray-500">
          Place an order from the menu to track kitchen preparation and live delivery updates here.
        </p>
        <Link
          href="/"
          className="inline-block bg-black text-white text-sm font-bold px-5 py-3 rounded-xl"
        >
          Explore Menu
        </Link>
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900">Your Orders</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Track kitchen preparation, rider assignment, and delivery route progress.
          </p>
        </div>
        <Link href="/" className="text-xs font-bold text-gray-700 hover:text-black">
          Back to Menu
        </Link>
      </div>

      {orders.map((order, idx) => {
        const rawStatus = safeText(order.status, 'PLACED').toUpperCase()
        const kitchenStatusText = safeText(order.kitchen_status).toUpperCase()
        const riderStatusText = safeText(order.rider_status).toUpperCase()

        const isKitchenPreparing =
          kitchenStatusText === 'PREPARING' ||
          kitchenStatusText === 'ACCEPTED' ||
          rawStatus === 'PREPARING' ||
          rawStatus === 'ACCEPTED'

        const riderNameText = safeText(order.rider_name)
        const isRiderAssigned =
          Boolean(riderNameText) ||
          riderStatusText === 'ASSIGNED' ||
          riderStatusText === 'PICKED_UP' ||
          riderStatusText === 'OUT_FOR_DELIVERY' ||
          rawStatus === 'RIDER_ASSIGNED' ||
          rawStatus === 'OUT_FOR_DELIVERY' ||
          rawStatus === 'DELIVERED'

        const displayCode =
          safeText(order.order_code) || `#${safeText(order.id).slice(0, 8).toUpperCase()}`
        const riderName = riderNameText || 'Delivery Partner'
        const riderPhone = safeText(order.rider_phone, '+918252568062')
        const riderOrigin = safeText(order.rider_origin, 'Rider Pickup')
        const deliveryAddrText = safeText(
          order.delivery_address,
          'Delivery area saved with order'
        )
        const customerAreaLabel = getAreaLabel(deliveryAddrText, order.delivery_area)
        const paymentModeText = safeText(order.payment_mode, 'COD')
        const totalAmountNum = Number(order.total_amount) || 0
        const parsedItems: OrderItemSummary[] = Array.isArray(order.items) ? order.items : []
        const orderMsgs = messagesByOrder[order.id] || []
        const isChatOpen = activeChatOrderId === order.id

        const markerLeft =
          rawStatus === 'DELIVERED'
            ? '88%'
            : rawStatus === 'OUT_FOR_DELIVERY' || riderStatusText === 'OUT_FOR_DELIVERY'
            ? '72%'
            : isRiderAssigned
            ? '48%'
            : isKitchenPreparing
            ? '30%'
            : '14%'

        return (
          <div
            key={safeText(order.id, String(idx))}
            className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm space-y-6"
          >
            {idx === 0 && (
              <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <div className="text-xs sm:text-sm font-semibold">
                  Order <span className="font-extrabold">{displayCode}</span> has been placed.
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-4">
              <div>
                <div className="font-extrabold text-base text-gray-900">{displayCode}</div>
                <div className="text-xs text-gray-500">
                  {order.created_at
                    ? new Date(order.created_at).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : ''}
                </div>
              </div>
              <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-amber-100 text-amber-900">
                {rawStatus === 'DELIVERED'
                  ? 'Delivered'
                  : rawStatus === 'OUT_FOR_DELIVERY'
                  ? 'Out for Delivery'
                  : isRiderAssigned
                  ? 'Rider has assigned'
                  : isKitchenPreparing
                  ? 'Restaurant Preparing'
                  : 'Order Placed'}
              </span>
            </div>

            {/* Independent Kitchen & Rider Statuses */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div
                className={`p-3.5 rounded-2xl border flex items-center justify-between ${
                  isKitchenPreparing
                    ? 'bg-amber-50/70 border-amber-300 text-amber-950'
                    : 'bg-gray-50 border-gray-200 text-gray-700'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <ChefHat className="w-4 h-4 shrink-0" />
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider opacity-70">
                      Kitchen Status
                    </div>
                    <div className="text-xs font-extrabold">
                      {isKitchenPreparing ? 'Restaurant Preparing' : 'Order Received'}
                    </div>
                  </div>
                </div>
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    isKitchenPreparing ? 'bg-amber-500 animate-pulse' : 'bg-gray-300'
                  }`}
                />
              </div>

              <div
                className={`p-3.5 rounded-2xl border flex items-center justify-between ${
                  isRiderAssigned
                    ? 'bg-emerald-50/70 border-emerald-300 text-emerald-950'
                    : 'bg-gray-50 border-gray-200 text-gray-700'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Bike className="w-4 h-4 shrink-0" />
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider opacity-70">
                      Rider Status
                    </div>
                    <div className="text-xs font-extrabold">
                      {isRiderAssigned ? 'Rider has assigned' : 'Waiting for rider'}
                    </div>
                  </div>
                </div>
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    isRiderAssigned ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'
                  }`}
                />
              </div>
            </div>

            {/* Rider Contact & In-App Message with Red/Green Readiness Dot */}
            <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-black text-amber-400 flex items-center justify-center">
                    <Bike className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-gray-400">
                      {isRiderAssigned ? 'Rider has assigned' : 'Waiting for rider'}
                    </div>
                    <div className="text-sm font-extrabold text-gray-900">
                      {isRiderAssigned
                        ? `${riderName} is assigned to your order`
                        : 'Waiting for rider assignment'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    aria-label={isRiderAssigned ? 'Rider available' : 'Waiting for rider'}
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      isRiderAssigned ? 'bg-emerald-500' : 'bg-rose-500'
                    }`}
                  />
 <a
                    href={`tel:${riderPhone}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-black text-white text-xs font-bold hover:bg-gray-800 transition"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    <span>Call Rider</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => setActiveChatOrderId(isChatOpen ? null : order.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-gray-300 text-gray-900 text-xs font-bold hover:bg-gray-100 transition"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Message</span>
                  </button>
                </div>
              </div>

              {isChatOpen && (
                <div className="pt-3 border-t border-gray-200 space-y-3">
                  <div className="max-h-40 overflow-y-auto space-y-2 pr-1">
                    {orderMsgs.length === 0 ? (
                      <p className="text-xs text-gray-500">
                        Send a quick message regarding delivery instructions or road landmark.
                      </p>
                    ) : (
                      orderMsgs.map(m => (
                        <div
                          key={m.id}
                          className="bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs text-gray-800"
                        >
                          <span className="font-bold text-gray-900 mr-1.5">You:</span>
                          <span>{safeText(m.message)}</span>
                        </div>
                      ))
                    )}
                  </div>

                  <form onSubmit={e => handleSendMessage(order.id, e)} className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Write a message to your rider..."
                      value={draftMessage}
                      onChange={e => setDraftMessage(e.target.value)}
                      className="flex-1 bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs outline-none focus:border-black"
                    />
                    <button
                      type="submit"
                      disabled={sendingMsg}
                      className="inline-flex items-center gap-1 bg-black text-white text-xs font-bold px-3.5 py-2 rounded-xl hover:bg-gray-800"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send</span>
                    </button>
                  </form>
                </div>
              )}
            </div>

            {/* Square Route Board: Rider -> Restaurant -> Customer Area/Road */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-400">
                  Live Rider Location
                </span>
                <span
                  className={`text-xs font-semibold ${
                    isRiderAssigned ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {isRiderAssigned ? 'Rider has assigned' : 'Waiting for rider'}
                </span>
              </div>

              <div className="w-full max-w-sm mx-auto aspect-square rounded-2xl border border-gray-200 bg-gradient-to-br from-slate-50 via-amber-50/40 to-emerald-50/50 p-4 flex flex-col justify-between relative overflow-hidden">
                {/* Waypoint Pills: Rider Origin -> Masala Junction -> Customer Area/Road */}
                <div className="grid grid-cols-3 gap-1.5 text-[10px] font-bold text-gray-700 z-10">
                  <div className="bg-white/95 px-2 py-1.5 rounded-lg border border-gray-200 truncate text-center">
                    {riderOrigin}
                  </div>
                  <div className="bg-white/95 px-2 py-1.5 rounded-lg border border-gray-200 truncate text-center">
                    Masala Junction
                  </div>
                  <div className="bg-white/95 px-2 py-1.5 rounded-lg border border-gray-200 truncate text-center">
                    {customerAreaLabel}
                  </div>
                </div>

                {/* Connected Route Line: Rider -> Restaurant -> Delivery Road/Area */}
                <div className="my-auto px-3 z-10 space-y-3">
                  <div className="relative flex items-center justify-between">
                    <span className="w-3 h-3 rounded-full bg-slate-800 border-2 border-white shadow z-10" />
                    <span className="w-3 h-3 rounded-full bg-amber-500 border-2 border-white shadow z-10" />
                    <span className="w-3 h-3 rounded-full bg-emerald-600 border-2 border-white shadow z-10" />

                    <div className="absolute left-1.5 right-1.5 h-1.5 bg-gray-200 rounded-full -z-0">
                      <div
                        className="h-1.5 bg-emerald-500 rounded-full transition-all duration-500"
                        style={{ width: markerLeft }}
                      />
                    </div>

                    <div
                      className="absolute -top-4 -translate-x-1/2 transition-all duration-500 z-20"
                      style={{ left: markerLeft }}
                    >
                      <div className="w-9 h-9 rounded-full bg-black text-amber-400 border-2 border-white shadow-md flex items-center justify-center">
                        <Navigation className="w-4 h-4" />
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-between text-[10px] font-semibold text-gray-500 px-0.5">
                    <span>Rider</span>
                    <span>Restaurant</span>
                    <span className="truncate max-w-[95px] text-right">{customerAreaLabel}</span>
                  </div>
                </div>

                {/* Area / Road Overview Card (No raw lat/lng) */}
                <div className="bg-white/95 border border-gray-200 rounded-xl p-3 text-xs z-10">
                  <div className="font-bold text-gray-900">
                    {isRiderAssigned
                      ? `Route active via Masala Junction to ${customerAreaLabel}`
                      : 'Waiting for rider to begin route tracking'}
                  </div>
                  <div className="text-gray-500 truncate mt-0.5">{deliveryAddrText}</div>
                </div>
              </div>
            </div>

            {/* Items & Total */}
            <div className="pt-3 border-t border-gray-100 space-y-2 text-sm">
              {parsedItems.map((item, i) => {
                const qty = Number(item.quantity) || 1
                const price = Number(item.price) || 0
                return (
                  <div
                    key={`${safeText(item.name, 'item')}-${i}`}
                    className="flex justify-between text-gray-700"
                  >
                    <span>
                      {safeText(item.name)} × {qty}
                    </span>
                    <span className="font-semibold">₹{price * qty}</span>
                  </div>
                )
              })}
              <div className="flex justify-between items-center pt-2 border-t border-gray-100 font-extrabold text-gray-900">
                <span className="text-xs uppercase text-gray-500">{paymentModeText}</span>
                <span>Total: ₹{totalAmountNum}</span>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
