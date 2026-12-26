import { BRAND_CONFIG } from '../config/brand'

export interface SavedAddressItem {
  id: string
  tag: 'Home' | 'Office' | 'Other'
  label: string
  address: string
  pincode?: string
  latitude?: number | null
  longitude?: number | null
  isDefault: boolean
}

function keys(userId: string) {
  return {
    list: `${BRAND_CONFIG.storage.addresses}:${userId}`,
    selected: `${BRAND_CONFIG.storage.selectedAddressId}:${userId}`,
  }
}

export function loadLocalAddresses(userId: string): SavedAddressItem[] {
  if (typeof window === 'undefined' || !userId) return []
  try {
    const raw = window.localStorage.getItem(keys(userId).list)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(item => item && typeof item.address === 'string' && item.address.trim().length > 0)
      .map((item, idx) => ({
        id: String(item.id || `addr-${idx}`),
        tag: item.tag === 'Office' || item.tag === 'Other' ? item.tag : 'Home',
        label: String(item.label || item.tag || 'Home'),
        address: String(item.address).trim(),
        pincode: typeof item.pincode === 'string' ? item.pincode.trim() : '',
        latitude: item.latitude != null && Number.isFinite(Number(item.latitude)) ? Number(item.latitude) : null,
        longitude: item.longitude != null && Number.isFinite(Number(item.longitude)) ? Number(item.longitude) : null,
        isDefault: Boolean(item.isDefault),
      }))
  } catch {
    return []
  }
}

export function saveLocalAddresses(list: SavedAddressItem[], userId: string, selectedId?: string) {
  if (typeof window === 'undefined' || !userId) return
  const normalized = list.map((item, i) => ({
    ...item,
    isDefault: selectedId ? item.id === selectedId : item.isDefault || i === 0,
  }))
  const active = normalized.find(a => a.isDefault) || normalized[0]
  const finalList = normalized.map(a => ({ ...a, isDefault: active ? a.id === active.id : false }))
  const storage = keys(userId)
  window.localStorage.setItem(storage.list, JSON.stringify(finalList))
  if (active) window.localStorage.setItem(storage.selected, active.id)
  else window.localStorage.removeItem(storage.selected)
  window.dispatchEvent(new CustomEvent('chakho-addresses-updated', { detail: finalList }))
}

export function getSelectedAddress(list: SavedAddressItem[], userId: string): SavedAddressItem | null {
  if (list.length === 0) return null
  if (typeof window !== 'undefined' && userId) {
    const savedId = window.localStorage.getItem(keys(userId).selected)
    if (savedId) {
      const match = list.find(a => a.id === savedId)
      if (match) return match
    }
  }
  return list.find(a => a.isDefault) || list[0]
}

export function setSelectedAddressId(id: string, userId: string) {
  if (typeof window === 'undefined' || !userId) return
  window.localStorage.setItem(keys(userId).selected, id)
  const current = loadLocalAddresses(userId)
  saveLocalAddresses(current, userId, id)
}
