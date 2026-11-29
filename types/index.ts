export type UserRole = 'customer' | 'restaurant_partner' | 'rider' | 'super_admin'

export interface Restaurant {
  id: string
  slug: string
  name: string
  cuisine: string
  description?: string | null
  is_pure_veg: boolean
  is_active: boolean
  delivery_fee: number
  free_delivery_above: number
  prep_time_mins: number
}

export interface MenuItem {
  id: string
  restaurant_id: string
  name: string
  description?: string | null
  price: number
  mrp?: number | null
  item_type: 'single' | 'combo' | 'thali' | string
  is_veg: boolean
  is_available: boolean
  sort_order: number
  image_url?: string | null
  restaurants?: Restaurant | null
}

export type Product = MenuItem

export interface CartItem {
  product: MenuItem
  quantity: number
}

export interface DeliveryAddress {
  label?: string
  full_address: string
  area?: string
  landmark?: string
  pincode?: string
}

export interface Order {
  id: string
  order_number: string
  restaurant_id: string
  customer_id?: string | null
  rider_id?: string | null
  customer_name: string
  customer_phone: string
  delivery_address: DeliveryAddress | Record<string, unknown>
  items: CartItem[] | unknown
  item_total: number
  delivery_fee: number
  grand_total: number
  payment_method: 'UPI_ONLINE' | 'COD' | string
  payment_status: 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED' | string
  order_status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED' | string
  cooking_note?: string | null
  created_at: string
}

export interface UserProfile {
  id: string
  full_name?: string | null
  phone?: string | null
  email?: string | null
  role: UserRole
  assigned_restaurant_id?: string | null
}
