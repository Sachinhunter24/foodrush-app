'use client'
import { useEffect, useState, useCallback } from 'react'
import { createClient } from '../../../lib/supabase/client'
import { useRouter } from 'next/navigation'
import { Bike, Truck, CheckCircle, ShieldAlert } from 'lucide-react'

const supabase = createClient()

interface RiderOrder {
  id: string; order_number: string; customer_name: string
  customer_phone: string; delivery_address: { full_address?: string; area?: string } | null
  grand_total: number; payment_method: string; payment_status: string; order_status: string
}

export default function RiderBoardPage() {
  const [ok, setOk] = useState<boolean | null>(null)
  const [orders, setOrders] = useState<RiderOrder[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const router = useRouter()

  const loadOrders = useCallback(async () => {
    const { data } = await supabase
      .from('orders')
      .select('id, order_number, customer_name, customer_phone, delivery_address, grand_total, payment_method, payment_status, order_status')
      .in('order_status', ['READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'DELIVERED'])
      .order('created_at', { ascending: false })
    if (data) setOrders(data as RiderOrder[])
  }, [])

  useEffect(() => {
    let active = true
    ;(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return router.push('/login')
      const { data: prof } = await supabase.from('profiles').select('role').eq('id', user.id).single()
      if (!prof || (prof.role !== 'rider' && prof.role !== 'super_admin')) {
        if (active) setOk(false)
        return
      }
      if (active) setOk(true)
      await loadOrders()
    })()
    const ch = supabase.channel('rider-rt').on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => loadOrders()).subscribe()
    return () => { active = false; supabase.removeChannel(ch) }
  }, [router, loadOrders])

  const updateRiderOrder = async (id: string, nextStatus: string, markPaid = false) => {
    setBusy(id)
    const payload: Record<string, string> = { order_status: nextStatus }
    if (markPaid) payload.payment_status = 'PAID'
    await supabase.from('orders').update(payload).eq('id', id)
    await loadOrders()
    setBusy(null)
  }

  if (ok === null) return <div className="p-12 text-center text-sm text-gray-500">Checking Rider access...</div>
  if (ok === false) return (
    <div className="p-16 text-center space-y-2"><ShieldAlert className="w-9 h-9 text-red-500 mx-auto" /><h1 className="text-lg font-extrabold">Access Denied</h1></div>
  )

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      <div className="flex items-center gap-3 border-b pb-4"><Bike className="w-6 h-6" /><h1 className="text-2xl font-extrabold">Delivery Rider Board</h1></div>
      {orders.map(o => (
        <div key={o.id} className="bg-white rounded-2xl border p-4 space-y-2">
          <div className="flex justify-between"><span className="font-mono text-xs font-extrabold">#{o.order_number}</span><span className="text-xs font-bold">{o.order_status}</span></div>
          <p className="text-sm font-bold">{o.customer_name} • {o.customer_phone}</p>
          <p className="text-xs text-gray-600">{o.delivery_address?.full_address || ''} ({o.delivery_address?.area || ''})</p>
          <p className="text-xs font-semibold">₹{o.grand_total} • {o.payment_method} ({o.payment_status})</p>
          {o.order_status === 'READY_FOR_PICKUP' && <button type="button" disabled={busy === o.id} onClick={() => updateRiderOrder(o.id, 'OUT_FOR_DELIVERY')} className="px-3 py-1.5 rounded-lg bg-black text-white text-xs font-bold inline-flex items-center gap-1"><Truck className="w-3.5 h-3.5" />Pick Up</button>}
          {o.order_status === 'OUT_FOR_DELIVERY' && <button type="button" disabled={busy === o.id} onClick={() => updateRiderOrder(o.id, 'DELIVERED', true)} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1"><CheckCircle className="w-3.5 h-3.5" />Delivered & Paid</button>}
        </div>
      ))}
    </div>
  )
}
