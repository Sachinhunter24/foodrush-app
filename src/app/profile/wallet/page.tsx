'use client'

import Link from 'next/link'
import { ArrowLeft, Utensils, CreditCard } from 'lucide-react'

export default function WalletPage() {
  return (
    <div className="max-w-xl mx-auto px-4 py-6 space-y-5">
      <Link
        href="/profile"
        className="inline-flex items-center gap-2 text-xs font-extrabold text-gray-700 dark:text-neutral-300 hover:text-black dark:hover:text-white"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Profile</span>
      </Link>

      <div className="bg-gradient-to-r from-zinc-900 to-neutral-800 text-white rounded-3xl p-6 shadow-sm space-y-2">
        <div className="flex items-center gap-2 text-amber-300 text-xs font-extrabold uppercase tracking-wider">
          <Utensils className="w-4 h-4" />
          <span>FoodRush Wallet</span>
        </div>
        <div className="text-3xl font-extrabold">₹0.00</div>
        <p className="text-xs text-gray-300">
          Prepaid meal balance and schedule credits appear here automatically.
        </p>
      </div>

      <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-gray-100 dark:border-neutral-800 p-5 shadow-sm flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <CreditCard className="w-5 h-5 text-gray-800 dark:text-neutral-200" />
          <div>
            <div className="text-sm font-extrabold text-gray-900 dark:text-white">
              Monthly Meal Card
            </div>
            <div className="text-xs text-gray-500 dark:text-neutral-400">
              Link your monthly meal schedule or allowance
            </div>
          </div>
        </div>
        <Link
          href="/profile/meal-plan"
          className="px-4 py-2 rounded-xl bg-black dark:bg-amber-400 text-white dark:text-black text-xs font-extrabold"
        >
          Configure
        </Link>
      </div>
    </div>
  )
}
