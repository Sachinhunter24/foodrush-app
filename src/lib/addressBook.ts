import { BRAND_CONFIG } from '../config/brand'

export interface SavedAddressItem {
  id: string
  tag: 'Home' | 'Office' | 'Other'
  label: string
  address: string
  isDefault: boolean
}

const ADDRESS_LIST_KEY = BRAND_CONFIG.storage.addresses
const SELECTED_ADDRESS_KEY = BRAND_CONFIG.storage.selectedAddressId

export function loadLocalAddresses(): SavedAddressItem[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(ADDRESS_LIST_KEY)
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
        isDefault: Boolean(item.isDefault),
      }))
  } catch {
    return []
  }
}

export function saveLocalAddresses(list: SavedAddressItem[], selectedId?: string) {
  if (typeof window === 'undefined') return
  const normalized = list.map((item, i) => ({
    ...item,
    isDefault: selectedId ? item.id === selectedId : item.isDefault || i === 0,
  }))
  const active = normalized.find(a => a.isDefault) || normalized[0]
  const finalList = normalized.map(a => ({ ...a, isDefault: active ? a.id === active.id : false }))
  window.localStorage.setItem(ADDRESS_LIST_KEY, JSON.stringify(finalList))
  if (active) {
    window.localStorage.setItem(SELECTED_ADDRESS_KEY, active.id)
  }
  window.dispatchEvent(new CustomEvent('foodrush-addresses-updated', { detail: finalList }))
}

export function getSelectedAddress(list: SavedAddressItem[]): SavedAddressItem | null {
  if (list.length === 0) return null
  if (typeof window !== 'undefined') {
    const savedId = window.localStorage.getItem(SELECTED_ADDRESS_KEY)
    if (savedId) {
      const match = list.find(a => a.id === savedId)
      if (match) return match
    }
  }
  return list.find(a => a.isDefault) || list[0]
}

export function setSelectedAddressId(id: string) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(SELECTED_ADDRESS_KEY, id)
  const current = loadLocalAddresses()
  saveLocalAddresses(current, id)
}
