'use client'

import React, { useState } from 'react'
import { MapPin, Send, ExternalLink } from 'lucide-react'

export interface OrderLineItem {
  id: string
  name: string
  quantity: number
  price: number
}

export interface CustomerWhatsAppOrderPayload {
  orderId?: string
  customerName: string
  customerPhone: string
  writtenAddress: string
  gpsCoords?: { lat: number; lng: number } | null
  paymentType: 'COD' | 'ONLINE_PAID'
  billAmount: number
  items: OrderLineItem[]
}

export function buildExactPinMapUrl(
  gpsCoords?: { lat: number; lng: number } | null,
  writtenAddress?: string
): string {
  if (
    gpsCoords &&
    typeof gpsCoords.lat === 'number' &&
    typeof gpsCoords.lng === 'number' &&
    !Number.isNaN(gpsCoords.lat) &&
    !Number.isNaN(gpsCoords.lng)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${gpsCoords.lat},${gpsCoords.lng}`
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    (writtenAddress || '').trim()
  )}`
}

export function formatWhatsAppOrderMessage(payload: CustomerWhatsAppOrderPayload): string {
  const orderCode = payload.orderId || `CHK-${Math.floor(100000 + Math.random() * 900000)}`
  const mapUrl = buildExactPinMapUrl(payload.gpsCoords, payload.writtenAddress)

  const itemsLines = payload.items
    .filter(item => item.quantity > 0)
    .map(item => `• ${item.name} × ${item.quantity} (₹${item.price * item.quantity})`)
    .join('\n')

  const paymentLabel =
    payload.paymentType === 'ONLINE_PAID'
      ? 'Online Paid (PAID)'
      : 'Cash on Delivery (COD)'

  return [
    `*NEW ORDER — #${orderCode}*`,
    '',
    `*Customer:* ${payload.customerName.trim()}`,
    `*Mobile:* ${payload.customerPhone.trim()}`,
    '',
    `*Items & Quantity:*`,
    itemsLines || '• Items selected',
    '',
    `*Bill Amount:* ₹${payload.billAmount}`,
    `*Payment:* ${paymentLabel}`,
    '',
    `*Written Address:*`,
    payload.writtenAddress.trim() || 'Not provided',
    '',
    `*Exact GPS Pin Map:*`,
    mapUrl,
  ].join('\n')
}

export function openWhatsAppOrder(
  ownerWhatsAppNumber: string,
  payload: CustomerWhatsAppOrderPayload
): string {
  const cleanOwnerPhone = ownerWhatsAppNumber.replace(/\D/g, '')
  const message = formatWhatsAppOrderMessage(payload)
  const waUrl = `https://wa.me/${cleanOwnerPhone}?text=${encodeURIComponent(message)}`

  if (typeof window !== 'undefined') {
    window.open(waUrl, '_blank', 'noopener,noreferrer')
  }

  return message
}

interface WhatsAppCheckoutBarProps {
  ownerWhatsAppNumber: string
  items: OrderLineItem[]
  billAmount: number
  initialCoords?: { lat: number; lng: number } | null
  initialAddress?: string
}

export default function WhatsAppCheckoutBar({
  ownerWhatsAppNumber,
  items,
  billAmount,
  initialCoords = null,
  initialAddress = '',
}: WhatsAppCheckoutBarProps) {
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [writtenAddress, setWrittenAddress] = useState(initialAddress)
  const [paymentType, setPaymentType] = useState<'COD' | 'ONLINE_PAID'>('COD')
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(initialCoords)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const activeCoords = gpsCoords ?? initialCoords
  const activeAddress = writtenAddress || initialAddress
  const pinMapUrl = buildExactPinMapUrl(activeCoords, activeAddress)

  const handleFetchGpsPin = () => {
    setStatusMsg(null)
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatusMsg('Is device par GPS available nahi hai—written address check kar lein.')
      return
    }

    navigator.geolocation.getCurrentPosition(
      pos => {
        setGpsCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        })
        setStatusMsg('Exact GPS pin location set ho gayi.')
      },
      () => {
        setStatusMsg('GPS permission allow karein ya written address fill rakhein.')
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const handlePlaceOrder = (e: React.FormEvent) => {
    e.preventDefault()
    setStatusMsg(null)

    const cleanItems = items.filter(i => i.quantity > 0)
    if (cleanItems.length === 0) {
      setStatusMsg('Kam se kam 1 item select hona chahiye.')
      return
    }
    if (!customerName.trim() || !customerPhone.trim()) {
      setStatusMsg('Customer ka naam aur mobile number zaroori hai.')
      return
    }
    if (!activeAddress.trim() && !activeCoords) {
      setStatusMsg('Written address ya GPS pin location me se kam se kam ek set karein.')
      return
    }

    openWhatsAppOrder(ownerWhatsAppNumber, {
      customerName,
      customerPhone,
      writtenAddress: activeAddress,
      gpsCoords: activeCoords,
      paymentType,
      billAmount,
      items: cleanItems,
    })

    setStatusMsg('WhatsApp message taiyar hai—order details bhej di gayi hain.')
  }

  return (
    <form
      onSubmit={handlePlaceOrder}
      className="bg-white rounded-3xl border border-neutral-200 p-4 space-y-3 shadow-sm"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-extrabold text-neutral-900">Direct WhatsApp Order</h3>
        <span className="text-sm font-black text-neutral-900">₹{billAmount}</span>
      </div>

      <input
        type="text"
        value={customerName}
        onChange={e => setCustomerName(e.target.value)}
        placeholder="Customer ka naam *"
        className="w-full border border-neutral-300 rounded-xl px-3 py-2 text-xs font-bold outline-none"
      />

      <input
        type="tel"
        value={customerPhone}
        onChange={e => setCustomerPhone(e.target.value)}
        placeholder="Mobile number *"
        className="w-full border border-neutral-300 rounded-xl px-3 py-2 text-xs font-bold outline-none"
      />

      <textarea
        rows={2}
        value={writtenAddress}
        onChange={e => setWrittenAddress(e.target.value)}
        placeholder="Likha hua exact address (House/Flat, Gali, Landmark, Area)"
        className="w-full border border-neutral-300 rounded-xl px-3 py-2 text-xs font-bold outline-none"
      />

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleFetchGpsPin}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-900 text-xs font-extrabold"
        >
          <MapPin className="w-3.5 h-3.5 text-amber-600" />
          <span>{activeCoords ? 'GPS Pin Set' : 'Set GPS Pin'}</span>
        </button>

        <a
          href={pinMapUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-extrabold"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>Open Pin Map</span>
        </a>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setPaymentType('COD')}
          className={`py-2 rounded-xl text-xs font-extrabold border ${
            paymentType === 'COD'
              ? 'bg-neutral-950 text-amber-400 border-neutral-950'
              : 'bg-white text-neutral-700 border-neutral-300'
          }`}
        >
          COD
        </button>
        <button
          type="button"
          onClick={() => setPaymentType('ONLINE_PAID')}
          className={`py-2 rounded-xl text-xs font-extrabold border ${
            paymentType === 'ONLINE_PAID'
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-white text-neutral-700 border-neutral-300'
          }`}
        >
          Online Paid
        </button>
      </div>

      {statusMsg && (
        <p className="text-xs font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
          {statusMsg}
        </p>
      )}

      <button
        type="submit"
        className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center justify-center gap-2"
      >
        <Send className="w-4 h-4" />
        <span>Order & Send to WhatsApp</span>
      </button>
    </form>
  )
}
