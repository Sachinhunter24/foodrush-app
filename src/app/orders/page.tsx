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
  MapPin,
} from 'lucide-react'
import { createClient } from '../../../lib/supabase/client'

interface OrderItemSummary {
  id?: string
  name: string
  price: number
  quantity: number
}

interface OrderRecord {
  id: string
  order_code?: string
  created_at: string
  status: string
  items: OrderItemSummary[]
  total_amount: number
  payment_mode?: string
  delivery_address?: string
  latitude?: number | null
  longitude?: number | null
  rider_name?: string | null
  rider_phone?: string | null
  rider_lat?: number | null
  rider_lng?: number | null
}

interface OrderMessage {
  id: string
  order_id: string
  sender_role: string
  message: string
  created_at: string
}

const supabase = createClient()

const TRACKING_STEPS = [
  { key: 'PLACED', label: 'Order Placed' },
  { key: 'PREPARING', label: 'Restaurant Preparing' },
  { key: 'RIDER_ASSIGNED', label: 'Rider Assigned' },
  { key: 'OUT_FOR_DELIVERY', label: 'Out for Delivery' },
  { key: 'DELIVERED', label: 'Delivered' },
]

function normalizeStepIndex(status?: string) {
  const s = (status || 'PLACED').toUpperCase()
  if (s === 'DELIVERED') return 4
  if (s === 'OUT_FOR_DELIVERY' || s === 'ON_THE_WAY') return 3
  if (s === 'RIDER_ASSIGNED' || s === 'PICKED_UP') return 2
  if (s === 'PREPARING' || s === 'ACCEPTED' || s === 'COOKING') return 1
  return 0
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
          Place an order from the menu to track preparation and live delivery updates here.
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
            Real-time kitchen progress, rider contact, and live delivery tracking.
          </p>
        </div>
        <Link href="/" className="text-xs font-bold text-gray-700 hover:text-black">
          Back to Menu
        </Link>
      </div>

      {orders.map((order, idx) => {
        const stepIdx = normalizeStepIndex(order.status)
        const displayCode = order.order_code || `#${order.id.slice(0, 8).toUpperCase()}`
        const isRiderAssigned = stepIdx >= 2 || Boolean(order.rider_name)
        const riderName = order.rider_name || 'Delivery Partner'
        const riderPhone = order.rider_phone || '+918252568062'
        const orderMsgs = messagesByOrder[order.id] || []
        const isChatOpen = activeChatOrderId === order.id

        const pinProgress =
          stepIdx >= 4 ? '82%' : stepIdx === 3 ? '66%' : stepIdx === 2 ? '45%' : stepIdx === 1 ? '25%' : '15%'

        return (
          <div
            key={order.id}
            className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm space-y-6"
          >
            {/* Order Placed Banner */}
            {idx === 0 && (
              <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <div className="text-xs sm:text-sm font-semibold">
                  Order <span className="font-extrabold">{displayCode}</span> has been placed.
                </div>
              </div>
            )}

            {/* Header Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-4">
              <div>
                <div className="font-extrabold text-base text-gray-900">{displayCode}</div>
                <div className="text-xs text-gray-500">
                  {new Date(order.created_at).toLocaleString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
              </div>
              <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-amber-100 text-amber-900">
                {TRACKING_STEPS[stepIdx].label}
              </span>
            </div>

            {/* Live Order Tracking Timeline */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-400">
                <ChefHat className="w-4 h-4 text-gray-700" />
                <span>Live Order Tracking</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {TRACKING_STEPS.map((step, i) => {
                  const completed = i <= stepIdx
                  const current = i === stepIdx
                  return (
                    <div
                      key={step.key}
                      className={`p-2.5 rounded-xl border text-left transition ${
                        current
                          ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                          : completed
                          ? 'bg-gray-50 border-gray-200 text-gray-800'
                          : 'bg-white border-gray-100 text-gray-400'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-extrabold">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            current
                              ? 'bg-emerald-500 animate-pulse'
                              : completed
                              ? 'bg-gray-800'
                              : 'bg-gray-200'
                          }`}
                        />
                        <span>{step.label}</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Rider Status, Call & In-App Message */}
            <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-black text-amber-400 flex items-center justify-center">
                    <Bike className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-gray-400">
                      {isRiderAssigned ? 'Rider Assigned' : 'Rider Assignment'}
                    </div>
                    <div className="text-sm font-extrabold text-gray-900">
                      {isRiderAssigned
                        ? `${riderName} is assigned to your order`
                        : 'A rider will be assigned once preparation is underway'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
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
                        Send a quick note to your rider (for example, gate instructions or landmark).
                      </p>
                    ) : (
                      orderMsgs.map(m => (
                        <div
                          key={m.id}
                          className="bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs text-gray-800"
                        >
                          <span className="font-bold text-gray-900 mr-1.5">You:</span>
                          <span>{m.message}</span>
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

            {/* Square Live Rider Location Board */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-400">
                  Live Rider Location
                </span>
                <span className="text-xs font-semibold text-emerald-700">
                  {order.rider_lat && order.rider_lng
                    ? 'Live GPS Active'
                    : isRiderAssigned
                    ? 'Tracking route to you'
                    : 'Awaiting live rider pin'}
                </span>
              </div>

              <div className="w-full max-w-sm mx-auto aspect-square rounded-2xl border border-gray-200 bg-gradient-to-br from-slate-50 via-amber-50/40 to-emerald-50/50 p-4 flex flex-col justify-between relative overflow-hidden">
                <div className="flex items-center justify-between text-[11px] font-semibold text-gray-600 z-10">
                  <span className="inline-flex items-center gap-1 bg-white/90 px-2.5 py-1 rounded-lg border border-gray-200">
                    <ChefHat className="w-3.5 h-3.5 text-amber-600" />
                    Masala Junction
                  </span>
                  <span className="inline-flex items-center gap-1 bg-white/90 px-2.5 py-1 rounded-lg border border-gray-200">
                    <MapPin className="w-3.5 h-3.5 text-rose-600" />
                    Your Pin
                  </span>
         </div>

                {/* Route & Live Rider Marker */}
                <div className="my-auto px-4 z-10">
                  <div className="relative h-2 w-full bg-gray-200 rounded-full">
                    <div
                      className="h-2 bg-emerald-500 rounded-full transition-all duration-500"
                      style={{ width: pinProgress }}
                    />
                    <div
                      className="absolute -top-3.5 -translate-x-1/2 transition-all duration-500"
                      style={{ left: pinProgress }}
                    >
                      <div className="w-9 h-9 rounded-full bg-black text-amber-400 border-2 border-white shadow-md flex items-center justify-center">
                        <Navigation className="w-4 h-4" />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-white/95 border border-gray-200 rounded-xl p-3 text-xs z-10">
                  <div className="font-bold text-gray-900">
                    {order.rider_lat && order.rider_lng
                      ? 'Rider is actively sharing live location.'
                      : TRACKING_STEPS[stepIdx].label}
                  </div>
                  <div className="text-gray-500 truncate mt-0.5">
                    {order.delivery_address || 'Delivery address saved with your order'}
                  </div>
                </div>
              </div>
            </div>

            {/* Items & Total */}
            <div className="pt-3 border-t border-gray-100 space-y-2 text-sm">
              {(order.items || []).map((item, i) => (
                <div key={`${item.name}-${i}`} className="flex justify-between text-gray-700">
                  <span>
                    {item.name} × {item.quantity}
                  </span>
                  <span className="font-semibold">₹{item.price * item.quantity}</span>
                </div>
              ))}
              <div className="flex justify-between items-center pt-2 border-t border-gray-100 font-extrabold text-gray-900">
                <span className="text-xs uppercase text-gray-500">
                  {order.payment_mode || 'COD'}
                </span>
                <span>Total: ₹{order.total_amount}</span>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
