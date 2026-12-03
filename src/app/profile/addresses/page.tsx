'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, MapPin, Home, Briefcase, CheckCircle2, Trash2, Star } from 'lucide-react'
import { createClient } from '../../../../lib/supabase/client'
import {
  loadLocalAddresses,
  saveLocalAddresses,
  setSelectedAddressId,
  SavedAddressItem,
} from '../../../lib/addressBook'

const supabase = createClient()

export default function AddressBookPage() {
  const router = useRouter()
  const [userId, setUserId] = useState<string | null>(null)
  const [addresses, setAddresses] = useState<SavedAddressItem[]>([])
  const [tag, setTag] = useState<'Home' | 'Office' | 'Other'>('Home')
  const [customLabel, setCustomLabel] = useState('')
  const [addressInput, setAddressInput] = useState('')
  const [statusMsg, setStatusMsg] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const localList = loadLocalAddresses()
    setAddresses(localList)

    const init = async () => {
      try {
        const { data } = await supabase.auth.getUser()
        const user = data?.user ?? null
        if (!user) {
          router.push('/login')
          return
        }
        setUserId(user.id)

        const { data: profile } = await supabase
          .from('profiles')
          .select('address_line')
          .eq('id', user.id)
          .maybeSingle()

        if (profile?.address_line && localList.length === 0) {
          const seeded: SavedAddressItem[] = [
            {
              id: 'primary-saved',
              tag: 'Home',
              label: 'Home',
              address: String(profile.address_line).trim(),
              isDefault: true,
            },
          ]
          saveLocalAddresses(seeded, seeded[0].id)
          setAddresses(seeded)
        }
      } catch {
        // Keep local addresses if network call fails
      } finally {
        setLoading(false)
      }
    }

    init()
  }, [router])

  const syncPrimaryToSupabase = async (activeItem: SavedAddressItem | undefined) => {
    if (!userId || !activeItem) return
    try {
      await supabase.from('profiles').upsert({
        id: userId,
        address_line: activeItem.address,
        updated_at: new Date().toISOString(),
      })
    } catch {
      // Local storage remains intact
    }
  }

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanAddr = addressInput.trim()
    if (!cleanAddr) return

    const finalLabel = customLabel.trim() || tag
    const newItem: SavedAddressItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      tag,
      label: finalLabel,
      address: cleanAddr,
      isDefault: true,
    }

    const updated = [newItem, ...addresses.map(a => ({ ...a, isDefault: false }))]
    saveLocalAddresses(updated, newItem.id)
    setAddresses(updated)
    setAddressInput('')
    setCustomLabel('')
    setStatusMsg(`"${finalLabel}" saved and selected for your orders.`)
    await syncPrimaryToSupabase(newItem)
  }

  const handleSelectDefault = async (id: string) => {
    setSelectedAddressId(id)
    const updated = loadLocalAddresses()
    setAddresses(updated)
    const active = updated.find(a => a.id === id)
    setStatusMsg(`"${active?.label || 'Address'}" selected for order checkout.`)
    await syncPrimaryToSupabase(active)
  }

  const handleDelete = async (id: string) => {
    const remaining = addresses.filter(a => a.id !== id)
    const nextSelected = remaining[0]?.id
    saveLocalAddresses(remaining, nextSelected)
    const normalized = loadLocalAddresses()
    setAddresses(normalized)
    setStatusMsg('Address removed.')
    await syncPrimaryToSupabase(normalized[0])
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-6 space-y-5">
      <Link
        href="/profile"
        className="inline-flex items-center gap-2 text-xs font-extrabold text-gray-700 dark:text-neutral-300 hover:text-black dark:hover:text-white"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Profile</span>
      </Link>

      <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-gray-100 dark:border-neutral-800 p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-black dark:bg-amber-400 text-amber-400 dark:text-black flex items-center justify-center">
            <MapPin className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-gray-900 dark:text-white">Address Book</h1>
            <p className="text-xs text-gray-500 dark:text-neutral-400">
              Save multiple delivery addresses and pick whichever you want during order checkout
            </p>
          </div>
        </div>

        <form onSubmit={handleAddAddress} className="space-y-3.5 border-b border-gray-100 dark:border-neutral-800 pb-5">
          <div className="flex flex-wrap gap-2">
            {(['Home', 'Office', 'Other'] as const).map(itemTag => (
              <button
                key={itemTag}
                type="button"
                onClick={() => setTag(itemTag)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                  tag === itemTag
                    ? 'bg-black dark:bg-amber-400 text-white dark:text-black border-black dark:border-amber-400'
                    : 'bg-gray-50 dark:bg-neutral-800 text-gray-700 dark:text-neutral-200 border-gray-200 dark:border-neutral-700'
                }`}
              >
                {itemTag === 'Home' && <Home className="w-3.5 h-3.5" />}
                {itemTag === 'Office' && <Briefcase className="w-3.5 h-3.5" />}
                <span>{itemTag}</span>
              </button>
            ))}
          </div>

          <input
            type="text"
            value={customLabel}
            onChange={e => setCustomLabel(e.target.value)}
            placeholder={`Custom label (optional, e.g., ${tag} - N Road)`}
            className="w-full border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-black"
          />

          <textarea
            rows={2}
            required
            value={addressInput}
            onChange={e => setAddressInput(e.target.value)}
            placeholder="House / Flat No., Road / Street (e.g., H Road, N Road, Bistupur, Adityapur), Landmark"
            className="w-full border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-black"
          />

          <button
            type="submit"
            className="w-full bg-black dark:bg-amber-400 hover:bg-gray-800 dark:hover:bg-amber-300 text-white dark:text-black text-xs font-extrabold py-3 rounded-xl transition"
          >
            Add & Select Address for Orders
          </button>
        </form>

        {statusMsg && (
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 p-3 rounded-xl">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        <div className="space-y-3">
          <div className="text-xs font-extrabold uppercase tracking-wider text-gray-400">
            Saved Addresses ({addresses.length})
          </div>

          {loading ? (
            <p className="text-xs text-gray-500">Loading saved addresses...</p>
          ) : addresses.length === 0 ? (
            <p className="text-xs text-gray-500 dark:text-neutral-400">
              No saved addresses yet. Add one above so it appears automatically when you order.
            </p>
          ) : (
            addresses.map(item => (
              <div
                key={item.id}
                className={`p-4 rounded-2xl border transition flex items-start justify-between gap-3 ${
                  item.isDefault
                    ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/25'
                    : 'border-gray-200 dark:border-neutral-800 bg-gray-50/60 dark:bg-neutral-800/40'
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-extrabold text-gray-900 dark:text-white">
                      {item.label}
                    </span>
                    {item.isDefault && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-600 text-white">
                        <Star className="w-2.5 h-2.5" />
                        Selected for Order
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-700 dark:text-neutral-300 break-words">
                    {item.address}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!item.isDefault && (
                    <button
                      type="button"
                      onClick={() => handleSelectDefault(item.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-neutral-900 border border-gray-300 dark:border-neutral-700 text-[11px] font-bold text-gray-900 dark:text-white hover:bg-gray-100"
                    >
                      Use
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    aria-label="Delete address"
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
