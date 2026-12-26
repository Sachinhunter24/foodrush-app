'use client'

import { useCartStore } from '../lib/cartStore'
import { X, Plus, Minus, Trash2, ShoppingBag } from 'lucide-react'
import Link from 'next/link'

interface Props {
  isOpen: boolean
  onClose: () => void
}

export default function CartDrawer({ isOpen, onClose }: Props) {
  const { items, increaseQuantity, decreaseQuantity, removeItem, getTotalPrice, getTotalItems } = useCartStore()

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-xs z-40"
          onClick={onClose}
        />
      )}

      <div
        className={`fixed top-0 right-0 h-full w-full sm:w-96 bg-white shadow-2xl z-50 transform transition-transform duration-300 flex flex-col ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between p-5 border-b border-gray-100">
          <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
            <ShoppingBag className="w-4 h-4" />
            Your Cart ({getTotalItems()})
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center hover:bg-gray-100 rounded-full"
          >
            <X className="w-4 h-4 text-gray-500" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-gray-400 gap-2">
              <ShoppingBag className="w-10 h-10 text-gray-300" />
              <p className="text-sm font-medium">Cart khali hai</p>
            </div>
          ) : (
            items.map(item => (
              <div key={item.product.id} className="bg-gray-50 rounded-2xl p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900 text-sm truncate">{item.product.name}</p>
                  <p className="text-xs text-gray-600 font-bold mt-0.5">
                    ₹{item.product.price * item.quantity}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => decreaseQuantity(item.product.id)}
                    className="w-7 h-7 rounded-lg bg-gray-200 hover:bg-gray-300 flex items-center justify-center"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="text-xs font-bold w-5 text-center">{item.quantity}</span>
                  <button
                    type="button"
                    onClick={() => increaseQuantity(item.product.id)}
                    disabled={item.quantity >= 20}
                    className="w-7 h-7 rounded-lg bg-gray-200 hover:bg-gray-300 flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed"
                    aria-label={item.quantity >= 20 ? "Maximum 20 items reached" : "Increase quantity"}
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeItem(item.product.id)}
                    className="w-7 h-7 rounded-lg hover:bg-red-50 flex items-center justify-center text-red-500"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {items.length > 0 && (
          <div className="p-5 border-t border-gray-100 bg-white">
            <div className="flex items-center justify-between mb-4">
              <span className="text-sm text-gray-500 font-medium">Item Total</span>
              <span className="text-xl font-extrabold text-gray-900">₹{getTotalPrice()}</span>
            </div>
            <Link
              href="/cart"
              onClick={onClose}
              className="block w-full bg-black hover:bg-gray-800 text-white text-center font-semibold py-3 rounded-xl text-sm transition"
            >
              Proceed to Checkout
            </Link>
          </div>
        )}
      </div>
    </>
  )
}
