'use client'

import { MenuItem } from '../types/index'
import { useCartStore } from '../lib/cartStore'
import { Plus, Minus, ShoppingBag, AlertCircle } from 'lucide-react'
import Image from 'next/image'

interface Props {
  product: MenuItem
}

export default function ProductCard({ product }: Props) {
  const { addItem, decreaseQuantity, items } = useCartStore()
  const cartItem = items.find(i => i.product.id === product.id)
  const hasDiscount = typeof product.mrp === 'number' && product.mrp > product.price

  return (
    <div className="group relative bg-white rounded-3xl border border-gray-100 overflow-hidden hover:border-gray-300 hover:shadow-xl transition-all duration-300 flex flex-col justify-between">
      <div>
        <div className="relative h-48 bg-gray-50 overflow-hidden">
          {product.image_url ? (
            <Image
              width={800}
              height={600}
              src={product.image_url}
              alt={product.name}
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-amber-50 to-orange-100/60">
              <ShoppingBag className="w-12 h-12 text-orange-400/70" strokeWidth={1.3} />
            </div>
          )}

          <div className="absolute top-3 left-3 bg-white/95 backdrop-blur-sm px-2.5 py-1 rounded-full text-xs font-semibold text-emerald-700 border border-emerald-200 flex items-center gap-1.5 shadow-sm">
            <span className="w-2.5 h-2.5 rounded-xs border border-emerald-700 flex items-center justify-center">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-700" />
            </span>
            <span>{product.item_type === 'thali' ? 'Thali' : product.item_type === 'combo' ? 'Combo' : 'Veg'}</span>
          </div>

          <div className="absolute top-3 right-3 bg-black text-white px-3 py-1 rounded-full text-sm font-bold shadow">
            ₹{product.price}
            {hasDiscount && (
              <span className="ml-1.5 text-xs font-normal line-through text-white/60">
                ₹{product.mrp}
              </span>
            )}
          </div>

          {!product.is_available && (
            <div className="absolute inset-0 bg-white/90 backdrop-blur-xs flex flex-col items-center justify-center gap-1.5">
              <AlertCircle className="w-7 h-7 text-red-500/80" strokeWidth={1.6} />
              <span className="text-gray-700 font-semibold text-sm">Out of Stock</span>
            </div>
          )}
        </div>

        <div className="p-5 pb-3">
          <h3 className="font-bold text-gray-900 text-lg leading-snug line-clamp-1 mb-1">
            {product.name}
          </h3>
          {product.description && (
            <p className="text-gray-500 text-sm line-clamp-2 leading-relaxed">
              {product.description}
            </p>
          )}
        </div>
      </div>

      <div className="px-5 pb-5 pt-2 flex items-center justify-between border-t border-gray-50">
        <span className="text-xs font-medium text-gray-400 uppercase tracking-wide">
          {product.item_type}
        </span>

        {!product.is_available ? (
          <button
            disabled
            className="text-xs font-semibold px-4 py-2 rounded-xl bg-gray-100 text-gray-400 cursor-not-allowed"
          >
            Unavailable
          </button>
        ) : cartItem ? (
          <div className="flex items-center gap-2 bg-black text-white rounded-xl px-2 py-1 shadow">
            <button
              type="button"
              onClick={() => decreaseQuantity(product.id)}
              className="p-1.5 hover:bg-white/15 rounded-lg transition"
              aria-label="Decrease quantity"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="text-sm font-bold min-w-5 text-center">{cartItem.quantity}</span>
            <button
              type="button"
              onClick={() => addItem(product)}
              disabled={cartItem.quantity >= 20}
              className="p-1.5 hover:bg-white/15 rounded-lg transition disabled:opacity-40 disabled:cursor-not-allowed"
              aria-label={cartItem.quantity >= 20 ? "Maximum 20 items reached" : "Increase quantity"}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => addItem(product)}
            className="flex items-center gap-1.5 text-sm font-semibold px-4 py-2 rounded-xl bg-black text-white hover:bg-gray-800 transition active:scale-95 shadow"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        )}
      </div>
    </div>
  )
}
