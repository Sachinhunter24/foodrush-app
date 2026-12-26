'use client'

import { useEffect, useRef, useState } from 'react'
import { createBrowserClient } from '@supabase/ssr'

declare global {
  interface Window {
    L?: any
  }
}

type Props = {
  address: string
  pincode: string
  latitude: number | null
  longitude: number | null
  onAddressChange: (value: string) => void
  onPincodeChange: (value: string) => void
  onLocationChange: (lat: number | null, lng: number | null) => void
  showSaveButton?: boolean
}

export default function FoodRushLocationPicker({
  address, pincode, latitude, longitude, onAddressChange, onPincodeChange, onLocationChange,
  showSaveButton = true,
}: Props) {
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [coordinates, setCoordinates] = useState<[number, number] | null>(
    latitude != null && longitude != null ? [latitude, longitude] : null
  )
  const mapElement = useRef<HTMLDivElement>(null)
  const mapObject = useRef<any>(null)
  const markerObject = useRef<any>(null)

  async function token() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (!url || !key) throw new Error('Supabase configuration missing')
    const client = createBrowserClient(url, key)
    const { data } = await client.auth.getSession()
    if (!data.session?.access_token) throw new Error('Please login first')
    return data.session.access_token
  }

  useEffect(() => {
    if (latitude != null && longitude != null) {
      setCoordinates([latitude, longitude])
    } else {
      setCoordinates(null)
    }
  }, [latitude, longitude])

  useEffect(() => {
    if (!/^[0-9]{6}$/.test(pincode) || latitude != null || longitude != null) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setMessage("Finding PIN code area...")
      try {
        const url = "https://nominatim.openstreetmap.org/search?postalcode=" +
          encodeURIComponent(pincode) +
          "&country=India&format=jsonv2&limit=1"
        const response = await fetch(url, {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        })
        if (!response.ok) throw new Error("PIN lookup unavailable")
        const results = await response.json()
        if (controller.signal.aborted) return
        const match = Array.isArray(results) ? results[0] : null
        const lat = Number(match?.lat)
        const lng = Number(match?.lon)
        if (!match || !Number.isFinite(lat) || !Number.isFinite(lng)) {
          setMessage("PIN area not found. Select the map location or use GPS.")
          return
        }
        setCoordinates([lat, lng])
        onLocationChange(lat, lng)
        setMessage("Approximate PIN area selected. Adjust the map pin to your doorstep.")
      } catch {
        if (!controller.signal.aborted)
          setMessage("PIN lookup failed. Please use GPS or select the map location.")
      }
    }, 700)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [pincode, latitude, longitude, onLocationChange])

  useEffect(() => {
    if (!mapElement.current || mapObject.current) return

    let cancelled = false
    const cssId = 'foodrush-leaflet-css'
    if (!document.getElementById(cssId)) {
      const link = document.createElement('link')
      link.id = cssId
      link.rel = 'stylesheet'
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'
      document.head.appendChild(link)
    }

    const loadScript = () => new Promise<void>((resolve, reject) => {
      if (window.L) return resolve()
      const existing = document.querySelector<HTMLScriptElement>('#foodrush-leaflet-js')
      if (existing) {
        existing.addEventListener('load', () => resolve(), { once: true })
        existing.addEventListener('error', () => reject(), { once: true })
        return
      }
      const script = document.createElement('script')
      script.id = 'foodrush-leaflet-js'
      script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'
      script.onload = () => resolve()
      script.onerror = () => reject()
      document.body.appendChild(script)
    })

    loadScript().then(() => {
      if (cancelled || !mapElement.current || !window.L) return
      const initial = coordinates || [22.8046, 86.2029]
      const map = window.L.map(mapElement.current).setView(initial, coordinates ? 17 : 5)
      window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map)

      const marker = window.L.marker(initial, { draggable: true }).addTo(map)
      const update = (latlng: any) => {
        const lat = Number(latlng.lat)
        const lng = Number(latlng.lng)
        setCoordinates([lat, lng])
        onLocationChange(lat, lng)
      }
      marker.on('dragend', (event: any) => update(event.target.getLatLng()))
      map.on('click', (event: any) => {
        marker.setLatLng(event.latlng)
        update(event.latlng)
      })
      mapObject.current = map
      markerObject.current = marker
      if (coordinates) update({ lat: coordinates[0], lng: coordinates[1] })
    }).catch(() => setMessage('Map load nahi hua. GPS button try karein.'))

    return () => {
      cancelled = true
      if (mapObject.current) {
        mapObject.current.remove()
        mapObject.current = null
        markerObject.current = null
      }
    }
  }, [])

  useEffect(() => {
    if (!coordinates || !mapObject.current || !markerObject.current) return
    mapObject.current.setView(coordinates, 18)
    markerObject.current.setLatLng(coordinates)
  }, [coordinates])

  function useGPS() {
    if (!navigator.geolocation) {
      setMessage('Is device par GPS available nahi hai.')
      return
    }
    setMessage('GPS location mil rahi hai…')
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude
        const lng = position.coords.longitude
        setCoordinates([lat, lng])
        onLocationChange(lat, lng)
        if (mapObject.current && markerObject.current) {
          mapObject.current.setView([lat, lng], 18)
          markerObject.current.setLatLng([lat, lng])
        }
        setMessage('Location selected. Map pin ko doorstep par adjust kar sakte hain.')
      },
      () => setMessage('GPS permission/location nahi mili. Browser location permission enable karein.'),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    )
  }

  async function saveAddress() {
    setSaving(true)
    setMessage('')
    try {
      const accessToken = await token()
      const response = await fetch('/api/customer/address', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          address_line: address,
          pincode,
          latitude: coordinates?.[0] ?? null,
          longitude: coordinates?.[1] ?? null,
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Address save failed')
      setMessage('Default delivery address saved to your account.')
    } catch (error: any) {
      setMessage(error?.message || 'Address save nahi hua.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="my-4 space-y-3 rounded-2xl border border-slate-700 bg-slate-900 p-4">
      <div>
        <p className="font-bold text-white">Delivery location <span className="text-red-400">*</span></p>
        <p className="mt-1 text-xs leading-5 text-slate-400">
          Set your delivery location. Use your current location or move the map pin to your exact doorstep.
          This helps our delivery partner find you easily and deliver your order without delays.
        </p>
      </div>
      <button type="button" onClick={useGPS}
        className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white">
        Use my current GPS location
      </button>
      <div ref={mapElement} className="h-64 w-full overflow-hidden rounded-xl bg-slate-800" />
      <p className="text-xs text-slate-400">
        Map par tap karein ya pin drag karke exact doorstep set karein.
        {coordinates ? ` GPS: ${coordinates[0].toFixed(6)}, ${coordinates[1].toFixed(6)}` : ' Location not selected.'}
      </p>
      {showSaveButton && (
        <button type="button" onClick={saveAddress} disabled={saving || !address.trim() || !/^[0-9]{6}$/.test(pincode)}
          className="rounded-xl border border-orange-500 px-4 py-2 text-sm font-bold text-orange-300 disabled:opacity-40">
          {saving ? 'Saving…' : 'Save as my default address'}
        </button>
      )}
      {message && <p className="text-xs text-slate-300">{message}</p>}
    </section>
  )
}
