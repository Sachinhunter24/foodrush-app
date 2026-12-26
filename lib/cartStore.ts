import { create } from 'zustand'
import { CartItem, MenuItem, Product } from '../types/index'

interface CartStore {
  items: CartItem[]
  userId: string | null
  setCartUser: (userId: string | null) => void
  syncMenuItems: (menu: MenuItem[]) => void
  addItem: (product: Product) => void
  removeItem: (productId: string) => void
  increaseQuantity: (productId: string) => void
  decreaseQuantity: (productId: string) => void
  clearCart: () => void
  getTotalPrice: () => number
  getTotalItems: () => number
}

const MAX_ITEM_QUANTITY = 20
const MAX_CART_ITEMS = 30

function storageKey(userId: string | null) {
  return userId ? `foodrush-cart:${userId}` : 'foodrush-guest-cart'
}

function toCartItems(raw: string | null): CartItem[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []

    return parsed.slice(0, MAX_CART_ITEMS).map((entry: any) => {
      const id = String(entry?.id ?? '')
      const name = String(entry?.name ?? '')
      const price = Number(entry?.price)
      const quantity = Number(entry?.qty)

      if (!id || !name || !Number.isSafeInteger(price) || price <= 0 ||
          !Number.isInteger(quantity) || quantity <= 0) return null

      const product: Product = {
        id, name, price,
        restaurant_id: '',
        description: null,
        mrp: null,
        item_type: 'single',
        is_veg: true,
        is_available: true,
        sort_order: 0,
        image_url: typeof entry.image === 'string' ? entry.image : null,
      }
      return { product, quantity: Math.min(quantity, MAX_ITEM_QUANTITY) }
    }).filter((item): item is CartItem => item !== null)
  } catch {
    return []
  }
}

function persistItems(items: CartItem[], userId: string | null) {
  if (typeof window === 'undefined') return
  const checkoutItems = items.map(({ product, quantity }) => ({
    id: product.id,
    name: product.name,
    price: Number(product.price),
    qty: quantity,
    image: product.image_url || null,
  }))
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(checkoutItems))
    if (userId) {
      window.localStorage.setItem(`chakho_cart:${userId}`, JSON.stringify(checkoutItems))
      window.localStorage.setItem(`cart:${userId}`, JSON.stringify(checkoutItems))
    }
  } catch (error) {
    console.error('Could not persist cart:', error)
  }
}

function updateItems(
  set: (state: Partial<CartStore>) => void,
  get: () => CartStore,
  items: CartItem[],
) {
  set({ items })
  persistItems(items, get().userId)
}

export const useCartStore = create<CartStore>((set, get) => ({
  items: [],
  userId: null,

  setCartUser: (userId) => {
    if (get().userId === userId) return
    let items: CartItem[] = []
    if (typeof window !== 'undefined') {
      items = toCartItems(window.localStorage.getItem(storageKey(userId)))
    }
    set({ userId, items })
  },

  syncMenuItems: (menu) => {
    const byId = new Map(menu.map(product => [product.id, product]))
    const current = get().items
    const next = current.map(item => {
      const fresh = byId.get(item.product.id)
      if (!fresh || !fresh.is_available) {
        return { ...item, product: fresh ?? { ...item.product, is_available: false } }
      }
      return { ...item, product: fresh }
    })
    updateItems(set, get, next)
  },

  addItem: (product) => {
    if (!product.is_available) return
    const current = get().items
    const existing = current.find(i => i.product.id === product.id)

    if (!existing && current.length >= MAX_CART_ITEMS) return

    const next = existing
      ? current.map(i => i.product.id === product.id
          ? { product, quantity: Math.min(i.quantity + 1, MAX_ITEM_QUANTITY) } : i)
      : [...current, { product, quantity: 1 }]
    updateItems(set, get, next)
  },

  removeItem: (productId) => {
    updateItems(set, get, get().items.filter(i => i.product.id !== productId))
  },

  increaseQuantity: (productId) => {
    const next = get().items.map(i => i.product.id === productId && i.product.is_available
      ? { ...i, quantity: Math.min(i.quantity + 1, MAX_ITEM_QUANTITY) } : i)
    updateItems(set, get, next)
  },

  decreaseQuantity: (productId) => {
    const current = get().items
    const item = current.find(i => i.product.id === productId)
    if (!item) return
    const next = item.quantity <= 1
      ? current.filter(i => i.product.id !== productId)
      : current.map(i => i.product.id === productId
          ? { ...i, quantity: i.quantity - 1 } : i)
    updateItems(set, get, next)
  },

  clearCart: () => updateItems(set, get, []),
  getTotalPrice: () => get().items.reduce(
    (total, item) => total + Number(item.product.price) * item.quantity, 0
  ),
  getTotalItems: () => get().items.reduce(
    (total, item) => total + item.quantity, 0
  ),
}))
