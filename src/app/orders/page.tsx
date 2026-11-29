'use client'

import { useEffect, useState } from 'react'
import { createClient } from '../../../lib/supabase/client'
import { useRouter } from 'next/navigation'
import { ShoppingBag, Clock, CheckCircle, Truck, Utensils } from 'lucide-react'
import Link from 'next/link'

const supabase = createClient()

interface OrderRow {
  id: string
  order_number: string
  items: Array<{ name: string; quantity: number; price: number }> | null
  grand_total: number
  payment_method: string
  payment_status: string
  order_status: string
  created_at: string
}

export default function OrdersPage() {
  const [orders, setOrders] = useState<OrderRow[]>([])
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  useEffect(() => {
    let active = true

    const fetchOrders = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        router.push('/login')
        return
      }
      const { data } = await supabase
        .from('orders')
        .select('id, order_number, items, grand_total, payment_method, payment_status, order_status, created_at')
        .eq('customer_id', user.id)
        .order('created_at', { ascending: false })
      if (active) {
        setOrders((data as OrderRow[]) || [])
        setLoading(false)
      }
    }

    fetchOrders()

    const channel = supabase
      .channel('customer-orders-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        fetchOrders()
      })
      .subscribe()

    return () => {
      active = false
      supabase.removeChannel(channel)
    }
  }, [router])

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12 space-y-4">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="h-36 bg-gray-100 rounded-2xl animate-pulse" />
        ))}
      </div>
    )
  }

  if (orders.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center">
        <div className="inline-flex items-center justify-center w-16 h-16 bg-gray-100 rounded-2xl mb-4">
          <ShoppingBag className="w-8 h-8 text-gray-400" />
        </div>
        <h2 className="text-2xl font-bold text-gray-900 mb-2">Abhi koi order nahi hai</h2>
        <p className="text-gray-500 text-sm mb-6">Masala Junction se apna pehla order place karo.</p>
        <Link href="/" className="inline-flex items-center gap-2 bg-black text-white text-sm font-semibold px-6 py-3 rounded-full">
          <Utensils className="w-4 h-4" />
          Browse Menu
        </Link>
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
      <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 mb-6">Your Orders</h1>
      <div className="space-y-4">
        {orders.map(order => {
          const itemsList = Array.isArray(order.items) ? order.items : []
          return (
            <div key={order.id} className="bg-white rounded-2xl border border-gray-100 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100">
                <div>
                  <span className="font-mono text-xs font-bold text-gray-900">#{order.order_number}</span>
                  <span className="text-xs text-gray-400 ml-3">{new Date(order.created_at).toLocaleString('en-IN')}</span>
                </div>
                <span className="text-xs font-bold px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 inline-flex items-center gap-1">
                  {order.order_status === 'DELIVERED' ? <CheckCircle className="w-3.5 h-3.5" /> : order.order_status === 'OUT_FOR_DELIVERY' ? <Truck className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                  {order.order_status}
                </span>
              </div>
              <div className="space-y-1.5 text-sm">
                {itemsList.map((it, idx) => (
                  <div key={idx} className="flex justify-between text-gray-700">
                    <span>{it.name} × {it.quantity}</span>
                    <span className="font-semibold">₹{it.price * it.quantity}</span>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-gray-100 text-sm">
                <span className="text-xs font-semibold text-gray-500">{order.payment_method} • {order.payment_status}</span>
                <span className="font-extrabold text-gray-900 text-base">Total: ₹{order.grand_total}</span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
