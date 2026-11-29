'use client'
import { useState, useEffect, useCallback } from 'react'
import { createClient } from '../lib/supabase/client'
import { MenuItem, Restaurant } from '../types/index'
import { Plus, Pencil, Trash2, X } from 'lucide-react'

const supabase = createClient()
const DEFAULT_REST_ID = '11111111-1111-4111-8111-111111111111'

export default function AdminProducts() {
  const [items, setItems] = useState<MenuItem[]>([])
  const [rests, setRests] = useState<Restaurant[]>([])
  const [loading, setLoading] = useState(true)
  const [editId, setEditId] = useState<string | null>(null)
  const [form, setForm] = useState({ name: '', item_type: 'single', price: '', description: '', restaurant_id: DEFAULT_REST_ID, is_veg: true, is_available: true })

  const fetchData = useCallback(async () => {
    setLoading(true)
    const [m, r] = await Promise.all([
      supabase.from('menu_items').select('*').order('sort_order', { ascending: true }),
      supabase.from('restaurants').select('*').order('name'),
    ])
    if (m.data) setItems(m.data as MenuItem[])
    if (r.data) setRests(r.data as Restaurant[])
    setLoading(false)
  }, [])

  useEffect(() => { fetchData() }, [fetchData])

  const startEdit = (it: MenuItem) => {
    setEditId(it.id)
    setForm({ name: it.name, item_type: it.item_type || 'single', price: String(it.price), description: it.description || '', restaurant_id: it.restaurant_id, is_veg: it.is_veg, is_available: it.is_available })
  }

  const resetForm = () => { setEditId(null); setForm({ name: '', item_type: 'single', price: '', description: '', restaurant_id: DEFAULT_REST_ID, is_veg: true, is_available: true }) }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const payload = { name: form.name.trim(), item_type: form.item_type, price: Number(form.price) || 0, description: form.description.trim() || null, restaurant_id: form.restaurant_id || DEFAULT_REST_ID, is_veg: form.is_veg, is_available: form.is_available }
    if (editId) await supabase.from('menu_items').update(payload).eq('id', editId)
    else await supabase.from('menu_items').insert(payload)
    resetForm()
    fetchData()
  }

  const delItem = async (id: string) => { await supabase.from('menu_items').delete().eq('id', id); fetchData() }

  if (loading) return <div className="p-8 text-center text-sm text-gray-500">Loading menu items...</div>

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Item name (e.g. Masala Dosa)" className="px-3 py-2 border rounded-xl text-sm" />
        <select value={form.item_type} onChange={e => setForm({ ...form, item_type: e.target.value })} className="px-3 py-2 border rounded-xl text-sm bg-white">
          <option value="single">single</option>
          <option value="combo">combo</option>
          <option value="thali">thali</option>
        </select>
        <input required type="number" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} placeholder="Price (₹)" className="px-3 py-2 border rounded-xl text-sm" />
        <select value={form.restaurant_id} onChange={e => setForm({ ...form, restaurant_id: e.target.value })} className="px-3 py-2 border rounded-xl text-sm bg-white">
          {rests.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <input value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Short description" className="px-3 py-2 border rounded-xl text-sm" />
        <div className="flex items-center gap-2">
          <button type="submit" className="px-4 py-2 bg-black text-white rounded-xl text-xs font-bold inline-flex items-center gap-1"><Plus className="w-3.5 h-3.5" />{editId ? 'Update' : 'Add Item'}</button>
          {editId && <button type="button" onClick={resetForm} className="px-3 py-2 border rounded-xl text-xs font-bold inline-flex items-center gap-1"><X className="w-3.5 h-3.5" />Cancel</button>}
        </div>
      </form>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {items.map(it => (
          <div key={it.id} className="bg-white rounded-xl border p-3.5 flex items-center justify-between gap-2">
            <div><p className="text-sm font-bold">{it.name}</p><p className="text-xs text-gray-500">₹{it.price} • {it.item_type} • {it.is_veg ? 'Veg' : 'Non-Veg'}</p></div>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => startEdit(it)} className="p-2 rounded-lg border hover:bg-gray-50"><Pencil className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => delItem(it.id)} className="p-2 rounded-lg border text-red-600 hover:bg-red-50"><Trash2 className="w-3.5 h-3.5" /></button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
