'use client'

import { useCartStore } from '../../../lib/cartStore'
import { createClient } from '../../../lib/supabase/client'
import { useRouter } from 'next/navigation'
import { Minus, Plus, Trash2, ShoppingBag, Utensils, MapPin, Banknote, Smartphone, LocateFixed, CheckCircle2 } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

const supabase = createClient()

export default function CartPage() {
  const { items, increaseQuantity, decreaseQuantity, removeItem, getTotalPrice, clearCart } = useCartStore()
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [address, setAddress] = useState('')
  const [area, setArea] = useState('Adityapur, Jamshedpur')
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [locating, setLocating] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'UPI_ONLINE'>('COD')
  const [upiRef, setUpiRef] = useState('')
  const [showUpiBox, setShowUpiBox] = useState(false)
  const [cookingNote, setCookingNote] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const router = useRouter()

  const itemTotal = getTotalPrice()
  const deliveryFee = itemTotal >= 99 ? 0 : 20
  const grandTotal = itemTotal + deliveryFee

  const handleDetectLocation = () => {
    setErrorMsg('')
    if (!navigator.geolocation) {
      setErrorMsg('Is browser mein location support nahi hai. Address manually likho.')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6))
        const lng = Number(pos.coords.longitude.toFixed(6))
        setCoords({ lat, lng })
        if (!address.trim()) {
          setAddress(`GPS Location (${lat}, ${lng})`)
        }
        setLocating(false)
      },
      () => {
        setLocating(false)
        setErrorMsg('Location permission allow karo ya apna full address niche likho.')
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const submitOrder = async (isPaidOnline: boolean) => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      router.push('/login')
      return
    }
    const primaryRestaurantId = items[0]?.product.restaurant_id || '11111111-1111-4111-8111-111111111111'
    setLoading(true)
    const orderNumber = `MJ-${Date.now().toString().slice(-6)}`
    const snapshotItems = items.map(i => ({
      menu_item_id: i.product.id,
      name: i.product.name,
      price: i.product.price,
      quantity: i.quantity,
      restaurant_id: i.product.restaurant_id,
    }))
    const { error } = await supabase.from('orders').insert({
      order_number: orderNumber,
      restaurant_id: primaryRestaurantId,
      customer_id: user.id,
      customer_name: customerName.trim(),
      customer_phone: customerPhone.trim(),
      delivery_address: {
        full_address: address.trim(),
        area: area.trim(),
        lat: coords?.lat ?? null,
        lng: coords?.lng ?? null,
        upi_ref: isPaidOnline ? (upiRef.trim() || 'UPI_VERIFIED') : null,
      },
      items: snapshotItems,
      item_total: itemTotal,
      delivery_fee: deliveryFee,
      grand_total: grandTotal,
      payment_method: paymentMethod,
      payment_status: isPaidOnline ? 'PAID' : 'PENDING',
      order_status: 'PLACED',
      cooking_note: cookingNote.trim() || null,
    })
    setLoading(false)
    if (error) {
      setErrorMsg(error.message || 'Order place nahi ho paya.')
      return
    }
    clearCart()
    router.push('/orders')
    router.refresh()
  }

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg('')
    if (!customerName.trim() || !customerPhone.trim() || !address.trim()) {
      setErrorMsg('Please enter your name, phone number, and delivery address.')
      return
    }
    if (paymentMethod === 'UPI_ONLINE' && !showUpiBox) {
      setShowUpiBox(true)
      return
    }
    await submitOrder(paymentMethod === 'UPI_ONLINE')
  }

  if (items.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center">
        <div className="inline-flex items-center justify-center w-16 h-16 bg-gray-100 rounded-2xl mb-4">
          <ShoppingBag className="w-8 h-8 text-gray-400" />
        </div>
        <h2 className="text-2xl font-bold text-gray-900 mb-2">Cart khali hai</h2>
        <p className="text-gray-500 text-sm mb-6">Masala Junction se items add karo.</p>
        <Link href="/" className="inline-flex items-center gap-2 bg-black text-white text-sm font-semibold px-6 py-3 rounded-full">
          <Utensils className="w-4 h-4" />
          Browse Menu
        </Link>
      </div>
    )
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 mb-8">Checkout ({items.length} items)</h1>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 space-y-3">
          {items.map(item => (
            <div key={item.product.id} className="bg-white rounded-2xl border border-gray-100 p-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="font-bold text-gray-900 text-base truncate">{item.product.name}</h3>
                <p className="text-xs text-gray-500 mt-0.5">₹{item.product.price} each</p>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5 bg-gray-100 rounded-xl px-2 py-1">
                  <button type="button" onClick={() => decreaseQuantity(item.product.id)} className="p-1 hover:bg-gray-200 rounded-lg"><Minus className="w-3.5 h-3.5" /></button>
                  <span className="text-sm font-bold w-5 text-center">{item.quantity}</span>
                  <button type="button" onClick={() => increaseQuantity(item.product.id)} className="p-1 hover:bg-gray-200 rounded-lg"><Plus className="w-3.5 h-3.5" /></button>
                </div>
                <span className="font-bold text-gray-900 text-sm w-14 text-right">₹{item.product.price * item.quantity}</span>
                <button type="button" onClick={() => removeItem(item.product.id)} className="p-2 text-red-500 hover:bg-red-50 rounded-lg"><Trash2 className="w-4 h-4" /></button>
              </div>
            </div>
          ))}
        </div>
        <form onSubmit={handlePlaceOrder} className="lg:col-span-5 bg-white rounded-3xl border border-gray-100 p-6 space-y-5 h-fit">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold text-gray-900 flex items-center gap-2 text-base"><MapPin className="w-4 h-4 text-amber-600" />Delivery Details</h2>
              <button type="button" onClick={handleDetectLocation} disabled={locating} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold transition">
                <LocateFixed className="w-3.5 h-3.5" />
                {locating ? 'Locating...' : coords ? 'GPS Saved' : 'Use Location'}
              </button>
            </div>
            {coords && (
              <p className="text-[11px] font-medium text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-xl flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                Location captured: {coords.lat}, {coords.lng}
              </p>
            )}
            <input type="text" placeholder="Your Name" value={customerName} onChange={e => setCustomerName(e.target.value)} className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm" />
            <input type="tel" placeholder="Phone Number" value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm" />
            <input type="text" placeholder="Area (e.g. Adityapur, Jamshedpur)" value={area} onChange={e => setArea(e.target.value)} className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm" />
            <textarea rows={2} placeholder="Full Address / House / Landmark" value={address} onChange={e => setAddress(e.target.value)} className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm" />
            <input type="text" placeholder="Cooking note (optional)" value={cookingNote} onChange={e => setCookingNote(e.target.value)} className="w-full px-3.5 py-2.5 border border-gray-200 rounded-xl text-sm" />
          </div>
          <div className="space-y-2 pt-2 border-t border-gray-100">
            <p className="text-xs font-bold uppercase tracking-wider text-gray-500">Payment Mode</p>
            <div className="grid grid-cols-2 gap-2.5">
              <button type="button" onClick={() => { setPaymentMethod('COD'); setShowUpiBox(false) }} className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold ${paymentMethod === 'COD' ? 'bg-black text-white border-black' : 'bg-gray-50 text-gray-700 border-gray-200'}`}><Banknote className="w-4 h-4" />COD</button>
              <button type="button" onClick={() => setPaymentMethod('UPI_ONLINE')} className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold ${paymentMethod === 'UPI_ONLINE' ? 'bg-black text-white border-black' : 'bg-gray-50 text-gray-700 border-gray-200'}`}><Smartphone className="w-4 h-4" />UPI Online</button>
            </div>
            {paymentMethod === 'UPI_ONLINE' && showUpiBox && (
              <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-3.5 space-y-2.5 mt-2">
                <p className="text-xs font-bold text-gray-900">Pay ₹{grandTotal} via UPI</p>
                <p className="text-[11px] text-gray-600">UPI ID: <span className="font-semibold text-gray-900">masalajunction@upi</span> — payment ke baad UTR / Ref ID daal kar order confirm karo.</p>
                <input type="text" placeholder="UPI UTR / Transaction Ref (optional)" value={upiRef} onChange={e => setUpiRef(e.target.value)} className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-xs" />
              </div>
            )}
          </div>
          <div className="space-y-2 pt-3 border-t border-gray-100 text-sm">
            <div className="flex justify-between text-gray-600"><span>Item Total</span><span>₹{itemTotal}</span></div>
            <div className="flex justify-between text-gray-600"><span>Delivery Fee</span><span>{deliveryFee === 0 ? 'FREE' : `₹${deliveryFee}`}</span></div>
            <div className="flex justify-between font-extrabold text-gray-900 text-base pt-2 border-t border-gray-100"><span>To Pay</span><span>₹{grandTotal}</span></div>
          </div>
          {errorMsg && <p className="text-xs font-medium text-red-600 bg-red-50 p-3 rounded-xl">{errorMsg}</p>}
          <button type="submit" disabled={loading} className="w-full bg-black hover:bg-gray-800 disabled:bg-gray-300 text-white font-bold py-3.5 rounded-xl text-sm transition">
            {loading ? 'Placing Order...' : paymentMethod === 'UPI_ONLINE' && showUpiBox ? `Confirm Paid • ₹${grandTotal}` : `Place Order • ₹${grandTotal}`}
          </button>
        </form>
      </div>
    </div>
  )
}
