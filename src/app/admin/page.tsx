'use client'
import { useEffect, useState, useCallback } from 'react'
import { createClient } from '../../../lib/supabase/client'
import { useRouter } from 'next/navigation'
import { ShieldCheck, ShieldAlert, Store, UtensilsCrossed } from 'lucide-react'

const supabase = createClient()

interface AdminRest { id: string; name: string; slug: string; cuisine: string; is_active: boolean }
interface AdminOrder { id: string; order_number: string; grand_total: number; order_status: string; payment_method: string }

export default function AdminBoardPage() {
  const [ok, setOk] = useState<boolean | null>(null)
  const [rests, setRests] = useState<AdminRest[]>([])
  const [orders, setOrders] = useState<AdminOrder[]>([])
  const [name, setName] = useState('')
  const [cuisine, setCuisine] = useState('Pizza & Burgers')
  const [msg, setMsg] = useState('')
  const router = useRouter()

  const loadAdmin = useCallback(async () => {
    const [r, o] = await Promise.all([
      supabase.from('restaurants').select('id, name, slug, cuisine, is_active').order('created_at'),
      supabase.from('orders').select('id, order_number, grand_total, order_status, payment_method').order('created_at', { ascending: false }).limit(20),
    ])
    if (r.data) setRests(r.data as AdminRest[])
    if (o.data) setOrders(o.data as AdminOrder[])
  }, [])

  useEffect(() => {
    let active = true
    ;(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return router.push('/login')
      const { data: prof } = await supabase.from('profiles').select('role').eq('id', user.id).single()
      if (active) setOk(prof?.role === 'super_admin')
      if (prof?.role === 'super_admin') await loadAdmin()
    })()
    return () => { active = false }
  }, [router, loadAdmin])

  const addRestaurant = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
    const { error } = await supabase.from('restaurants').insert({ name: name.trim(), slug, cuisine: cuisine.trim(), is_active: true })
    setMsg(error ? error.message : `${name.trim()} added!`)
    if (!error) { setName(''); await loadAdmin() }
  }

  if (ok === null) return <div className="p-12 text-center text-sm text-gray-500">Verifying Super Admin...</div>
  if (!ok) return <div className="p-16 text-center space-y-2"><ShieldAlert className="w-9 h-9 text-red-500 mx-auto" /><h1 className="text-lg font-extrabold">Super Admin Only</h1></div>

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-8">
      <div className="flex items-center gap-3 border-b pb-4"><ShieldCheck className="w-6 h-6" /><h1 className="text-2xl font-extrabold">Super Admin Board</h1></div>
      <form onSubmit={addRestaurant} className="bg-white rounded-2xl border p-4 flex flex-wrap gap-3">
        <input value={name} onChange={e => setName(e.target.value)} placeholder="New Brand / Kitchen (e.g. Royal Thali)" className="px-3 py-2 border rounded-xl text-sm flex-1 min-w-48" />
        <input value={cuisine} onChange={e => setCuisine(e.target.value)} placeholder="Cuisine" className="px-3 py-2 border rounded-xl text-sm w-44" />
        <button type="submit" className="px-4 py-2 bg-black text-white rounded-xl text-sm font-bold inline-flex items-center gap-1.5"><Store className="w-4 h-4" />Add Kitchen</button>
        {msg && <p className="w-full text-xs font-semibold text-emerald-700">{msg}</p>}
      </form>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border p-4 space-y-2"><h2 className="font-bold text-sm flex items-center gap-1.5"><UtensilsCrossed className="w-4 h-4" />Active Brands ({rests.length})</h2>{rests.map(r => <div key={r.id} className="text-xs flex justify-between py-1.5 border-b last:border-none"><span className="font-bold">{r.name}</span><span className="text-gray-500">{r.cuisine}</span></div>)}</div>
        <div className="bg-white rounded-2xl border p-4 space-y-2"><h2 className="font-bold text-sm">Recent Orders ({orders.length})</h2>{orders.map(o => <div key={o.id} className="text-xs flex justify-between py-1.5 border-b last:border-none"><span className="font-mono font-bold">#{o.order_number}</span><span>₹{o.grand_total} • {o.order_status}</span></div>)}</div>
      </div>
    </div>
  )
}
