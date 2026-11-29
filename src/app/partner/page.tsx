'use client'
import { useEffect, useState, useCallback } from 'react'
import { createClient } from '../../../lib/supabase/client'
import { useRouter } from 'next/navigation'
import { ChefHat, Flame, PackageCheck, ShieldAlert } from 'lucide-react'

const supabase = createClient()
const REST_ID = '11111111-1111-4111-8111-111111111111'

interface POrder {
  id: string; order_number: string; customer_name: string
  customer_phone: string; items: Array<{ name: string; quantity: number; price: number }> | null
  grand_total: number; order_status: string; payment_method: string; cooking_note: string | null
}
interface PItem { id: string; name: string; category: string; price: number; is_available: boolean }

export default function PartnerBoardPage() {
  const [ok, setOk] = useState<boolean | null>(null)
  const [restId, setRestId] = useState(REST_ID)
  const [orders, setOrders] = useState<POrder[]>([])
  const [menu, setMenu] = useState<PItem[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const router = useRouter()

  const loadData = useCallback(async (id: string) => {
    const [o, m] = await Promise.all([
      supabase.from('orders').select('id, order_number, customer_name, customer_phone, items, grand_total, order_status, payment_method, cooking_note').eq('restaurant_id', id).order('created_at', { ascending: false }),
      supabase.from('menu_items').select('id, name, category, price, is_available').eq('restaurant_id', id).order('name'),
    ])
    if (o.data) setOrders(o.data as POrder[])
    if (m.data) setMenu(m.data as PItem[])
  }, [])

  useEffect(() => {
    let active = true
    ;(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return router.push('/login')
      const { data: prof } = await supabase.from('profiles').select('role, assigned_restaurant_id').eq('id', user.id).single()
      if (!prof || (prof.role !== 'restaurant_partner' && prof.role !== 'super_admin')) {
        if (active) setOk(false)
        return
      }
      const id = prof.assigned_restaurant_id || REST_ID
      if (active) { setRestId(id); setOk(true) }
      await loadData(id)
    })()
    const ch = supabase.channel('partner-rt').on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => loadData(restId)).subscribe()
    return () => { active = false; supabase.removeChannel(ch) }
  }, [router, loadData, restId])

  const setStatus = async (id: string, next: string) => {
    setBusy(id)
    await supabase.from('orders').update({ order_status: next }).eq('id', id)
    await loadData(restId)
    setBusy(null)
  }
  const toggleStock = async (item: PItem) => {
    setBusy(item.id)
    await supabase.from('menu_items').update({ is_available: !item.is_available }).eq('id', item.id)
    await loadData(restId)
    setBusy(null)
  }
  if (ok === null) return <div className="p-12 text-center text-sm text-gray-500">Checking Partner access...</div>
  if (ok === false) return <div className="p-16 text-center space-y-2"><ShieldAlert className="w-9 h-9 text-red-500 mx-auto" /><h1 className="text-lg font-extrabold">Access Denied</h1></div>

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      <div className="flex items-center gap-3 border-b pb-4"><ChefHat className="w-6 h-6" /><h1 className="text-2xl font-extrabold">Kitchen Partner Board</h1></div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {orders.map(o => (
          <div key={o.id} className="bg-white rounded-2xl border p-4 space-y-2">
            <div className="flex justify-between"><span className="font-mono text-xs font-extrabold">#{o.order_number}</span><span className="text-xs font-bold">{o.order_status}</span></div>
            <p className="text-xs text-gray-600">{o.customer_name} • {o.customer_phone} • {o.payment_method}</p>
            {o.cooking_note && <p className="text-xs bg-amber-50 text-amber-900 p-2 rounded-lg">Note: {o.cooking_note}</p>}
            <div className="text-sm border-t pt-2 space-y-1">{(Array.isArray(o.items) ? o.items : []).map((it, idx) => <div key={idx} className="flex justify-between"><span>{it.name} × {it.quantity}</span><span>₹{it.price * it.quantity}</span></div>)}</div>
            <div className="flex gap-2 pt-1">
              {o.order_status === 'PLACED' && <button type="button" disabled={busy === o.id} onClick={() => setStatus(o.id, 'PREPARING')} className="px-3 py-1.5 rounded-lg bg-amber-500 text-xs font-bold inline-flex items-center gap-1"><Flame className="w-3.5 h-3.5" />Accept & Cook</button>}
              {o.order_status === 'PREPARING' && <button type="button" disabled={busy === o.id} onClick={() => setStatus(o.id, 'READY_FOR_PICKUP')} className="px-3 py-1.5 rounded-lg bg-black text-white text-xs font-bold inline-flex items-center gap-1"><PackageCheck className="w-3.5 h-3.5" />Mark Ready</button>}
            </div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">{menu.map(m => <div key={m.id} className="bg-white rounded-xl border p-3.5 flex items-center justify-between"><div><p className="text-sm font-bold">{m.name}</p><p className="text-xs text-gray-500">₹{m.price}</p></div><button type="button" disabled={busy === m.id} onClick={() => toggleStock(m)} className={`px-3 py-1.5 rounded-lg text-xs font-bold ${m.is_available ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'}`}>{m.is_available ? 'In Stock' : 'Sold Out'}</button></div>)}</div>
    </div>
  )
}
