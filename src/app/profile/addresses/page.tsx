'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft, MapPin, Home, Briefcase, CheckCircle2, AlertCircle,
  Trash2, Star, Pencil, X
} from 'lucide-react'
import { createClient } from '../../../../lib/supabase/client'
import type { SavedAddressItem } from '../../../lib/addressBook'
import FoodRushLocationPicker from '@/components/foodrush-location-picker'

const supabase = createClient()

type ApiAddress = {
  id: string
  tag: 'Home' | 'Office' | 'Other'
  label: string
  address_line: string
  pincode: string
  latitude: number | null
  longitude: number | null
  is_default: boolean
}

function mapAddress(item: ApiAddress): SavedAddressItem {
  return {
    id: item.id,
    tag: item.tag,
    label: item.label,
    address: item.address_line,
    pincode: item.pincode,
    latitude: item.latitude,
    longitude: item.longitude,
    isDefault: item.is_default,
  }
}

export default function AddressBookPage() {
  const router = useRouter()
  const [userId, setUserId] = useState<string | null>(null)
  const [addresses, setAddresses] = useState<SavedAddressItem[]>([])
  const [tag, setTag] = useState<'Home' | 'Office' | 'Other'>('Home')
  const [customLabel, setCustomLabel] = useState('')
  const [addressInput, setAddressInput] = useState('')
  const [pincodeInput, setPincodeInput] = useState('')
  const [latitude, setLatitude] = useState<number | null>(null)
  const [longitude, setLongitude] = useState<number | null>(null)
  const [statusMsg, setStatusMsg] = useState('')
  const [statusIsError, setStatusIsError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [checkoutFlow, setCheckoutFlow] = useState(false)

  const apiRequest = async (method: string, body?: Record<string, unknown>) => {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (!token) throw new Error('Your session expired. Please log in again.')

    const response = await fetch('/api/customer/address', {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })

    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Address request failed')
    return result
  }

  const loadAddresses = async (): Promise<SavedAddressItem[]> => {
    const result = await apiRequest('GET')
    const list: SavedAddressItem[] = (result.addresses || []).map(mapAddress)
    setAddresses(list)
    return list
  }

  const syncCheckoutAddress = (item?: SavedAddressItem) => {
    if (!userId) return
    const key = (name: string) => `${name}:${userId}`

    if (!item) {
      ;['chakho_delivery_address', 'chakho_pincode', 'chakho_lat', 'chakho_lng']
        .forEach(name => localStorage.removeItem(key(name)))
    } else {
      localStorage.setItem(key('chakho_delivery_address'), item.address)
      localStorage.setItem(key('chakho_pincode'), item.pincode || '')

      if (item.latitude != null && item.longitude != null) {
        localStorage.setItem(key('chakho_lat'), String(item.latitude))
        localStorage.setItem(key('chakho_lng'), String(item.longitude))
      } else {
        localStorage.removeItem(key('chakho_lat'))
        localStorage.removeItem(key('chakho_lng'))
      }
    }

    window.dispatchEvent(new CustomEvent('chakho-addresses-updated', {
      detail: item || null,
    }))
  }

  useEffect(() => {
    let active = true

    const init = async () => {
      try {
        const fromCheckout = new URLSearchParams(window.location.search).get('returnTo') === 'cart'
        setCheckoutFlow(fromCheckout)
        const { data } = await supabase.auth.getUser()
        const user = data?.user ?? null

        if (!user) {
          router.push('/login')
          return
        }

        if (!active) return
        setUserId(user.id)

        const result = await apiRequest('GET')
        if (!active) return

        const list: SavedAddressItem[] = (result.addresses || []).map(mapAddress)
        setAddresses(list)

        const checkoutId = localStorage.getItem(`chakho_checkout_address_id:${user.id}`)
        const selected = list.find(item => item.id === checkoutId) || list.find(item => item.isDefault) || list[0]
        if (selected) syncCheckoutAddressForUser(selected, user.id)
      } catch (error: any) {
        if (active) {
          setStatusMsg(error.message || 'Unable to load addresses.')
          setStatusIsError(true)
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    init()
    return () => { active = false }
  }, [router])

  const resetForm = () => {
    setEditingId(null)
    setTag('Home')
    setCustomLabel('')
    setAddressInput('')
    setPincodeInput('')
    setLatitude(null)
    setLongitude(null)
  }

  const handleEdit = (item: SavedAddressItem) => {
    setEditingId(item.id)
    setTag(item.tag)
    setCustomLabel(item.label)
    setAddressInput(item.address)
    setPincodeInput(item.pincode || '')
    setLatitude(item.latitude ?? null)
    setLongitude(item.longitude ?? null)
    setStatusMsg('')
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return

    const cleanAddr = addressInput.trim()
    const cleanPin = pincodeInput.trim()
    if (cleanAddr.length < 5 || cleanAddr.length > 500 || !/^\d{6}$/.test(cleanPin)) {
      setStatusMsg('Enter a valid address and 6-digit PIN code.')
      return
    }



    setSaving(true)
    setStatusMsg('')

    try {
      const body = {
        ...(editingId ? { id: editingId } : {}),
        tag,
        label: customLabel.trim() || tag,
        address_line: cleanAddr,
        pincode: cleanPin,
        latitude,
        longitude,
      }

      const result = await apiRequest(editingId ? 'PATCH' : 'POST', body)
      const list = await loadAddresses()

      const savedId = result.address?.id
      const selected = list.find(item => item.id === savedId)
      if (checkoutFlow && selected && userId) {
        localStorage.setItem(`chakho_checkout_address_id:${userId}`, selected.id)
        syncCheckoutAddress(selected)
        router.push('/cart')
        return
      }
      if (selected?.isDefault) syncCheckoutAddress(selected)

      setStatusMsg(editingId ? 'Address updated successfully.' : 'Address saved successfully.')
      setStatusIsError(false)
      resetForm()
    } catch (error: any) {
      setStatusMsg(error.message || 'Unable to save address.')
      setStatusIsError(true)
    } finally {
      setSaving(false)
    }
  }

  const handleUseForOrder = (item: SavedAddressItem) => {
    if (!userId) return
    localStorage.setItem(`chakho_checkout_address_id:${userId}`, item.id)
    syncCheckoutAddress(item)
    router.push('/cart')
  }
  const handleSelectDefault = async (id: string) => {
    if (saving) return
    setSaving(true)
    setStatusMsg('')

    try {
      await apiRequest('PATCH', { id, is_default: true })
      const list = await loadAddresses()
      const selected = list.find(item => item.id === id)
      syncCheckoutAddress(selected)
      setStatusMsg('Address selected for order checkout.')
      setStatusIsError(false)
    } catch (error: any) {
      setStatusMsg(error.message || 'Unable to select address.')
      setStatusIsError(true)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (saving) return
    if (!window.confirm('Delete this saved address?')) return

    setSaving(true)
    setStatusMsg('')

    try {
      await apiRequest('DELETE', { id })
      const list = await loadAddresses()
      syncCheckoutAddress(list.find(item => item.isDefault))
      setStatusMsg('Address removed.')
      setStatusIsError(false)
      if (editingId === id) resetForm()
    } catch (error: any) {
      setStatusMsg(error.message || 'Unable to delete address.')
      setStatusIsError(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-6 space-y-5">
      <Link
        href={checkoutFlow ? "/cart" : "/profile"}
        className="inline-flex items-center gap-2 text-xs font-extrabold text-gray-700 dark:text-neutral-300 hover:text-black dark:hover:text-white"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{checkoutFlow ? 'Back to Cart' : 'Back to Profile'}</span>
      </Link>

      <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-gray-100 dark:border-neutral-800 p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-black dark:bg-amber-400 text-amber-400 dark:text-black flex items-center justify-center">
            <MapPin className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-gray-900 dark:text-white">Address Book</h1>
            <p className="text-xs text-gray-500 dark:text-neutral-400">
              {checkoutFlow
                ? 'Choose an address for this order. Your account default will not change.'
                : 'Save multiple delivery addresses and manage your account default.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-3.5 border-b border-gray-100 dark:border-neutral-800 pb-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-gray-900 dark:text-white">
              {editingId ? 'Edit Address' : 'Add New Address'}
            </h2>
            {editingId && (
              <button type="button" onClick={resetForm} className="text-xs font-bold text-rose-600 inline-flex items-center gap-1">
                <X className="w-3.5 h-3.5" /> Cancel
              </button>
            )}
          </div>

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
            maxLength={40}
            onChange={e => setCustomLabel(e.target.value)}
            placeholder={`Custom label (optional, e.g., ${tag} - N Road)`}
            className="w-full border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-black"
          />

          <input
            type="text"
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={6}
            required
            value={pincodeInput}
            onChange={e => setPincodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="6-digit delivery PIN code"
            className="w-full border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-black"
          />

          <textarea
            rows={2}
            required
            maxLength={500}
            value={addressInput}
            onChange={e => setAddressInput(e.target.value)}
            placeholder="House / Flat No., Road / Street, Landmark"
            className="w-full border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-black"
          />

          <FoodRushLocationPicker
            address={addressInput}
            pincode={pincodeInput}
            latitude={latitude}
            longitude={longitude}
            onAddressChange={setAddressInput}
            onPincodeChange={setPincodeInput}
            onLocationChange={(lat, lng) => {
              setLatitude(lat)
              setLongitude(lng)
            }}
            showSaveButton={false}
          />

          <button
            type="submit"
            disabled={saving}
            className="w-full bg-black dark:bg-amber-400 hover:bg-gray-800 dark:hover:bg-amber-300 disabled:opacity-50 text-white dark:text-black text-xs font-extrabold py-3 rounded-xl transition"
          >
            {saving ? 'Please wait...' : editingId ? 'Save Address Changes' : 'Add Address'}
          </button>
        </form>

        {statusMsg && (
          <div className={`flex items-center gap-2 text-xs font-semibold p-3 rounded-xl ${
            statusIsError
              ? 'text-red-700 bg-red-50 dark:text-red-300 dark:bg-red-950/30'
              : 'text-emerald-700 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-950/30'
          }`}>
            {statusIsError
              ? <AlertCircle className="w-4 h-4 shrink-0" />
              : <CheckCircle2 className="w-4 h-4 shrink-0" />}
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
              No saved addresses yet. Add one above to use it during checkout.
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
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-extrabold text-gray-900 dark:text-white">{item.label}</span>
                    {item.isDefault && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-600 text-white">
                        <Star className="w-2.5 h-2.5" /> Account Default
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-700 dark:text-neutral-300 break-words">{item.address}</p>
                  <p className="text-[11px] text-gray-500 dark:text-neutral-400">PIN: {item.pincode || 'Not saved'}</p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {checkoutFlow ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleUseForOrder(item)}
                      className="px-2.5 py-1.5 rounded-lg bg-black dark:bg-amber-400 text-white dark:text-black text-[11px] font-bold disabled:opacity-50"  >
                      Use for this order
                    </button>
                  ) : !item.isDefault ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSelectDefault(item.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-neutral-900 border border-gray-300 dark:border-neutral-700 text-[11px] font-bold text-gray-900 dark:text-white hover:bg-gray-100 disabled:opacity-50"
                    >
                      Set as default
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleEdit(item)}
                    aria-label="Edit address"
                    className="p-1.5 rounded-lg text-gray-600 dark:text-neutral-300 hover:bg-gray-200 dark:hover:bg-neutral-700 disabled:opacity-50"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleDelete(item.id)}
                    aria-label="Delete address"
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50"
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

function syncCheckoutAddressForUser(item: SavedAddressItem, userId: string) {
  const key = (name: string) => `${name}:${userId}`
  localStorage.setItem(key('chakho_delivery_address'), item.address)
  localStorage.setItem(key('chakho_pincode'), item.pincode || '')

  if (item.latitude != null && item.longitude != null) {
    localStorage.setItem(key('chakho_lat'), String(item.latitude))
    localStorage.setItem(key('chakho_lng'), String(item.longitude))
  } else {
    localStorage.removeItem(key('chakho_lat'))
    localStorage.removeItem(key('chakho_lng'))
  }
}
