'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ShieldCheck, CheckCircle2 } from 'lucide-react'

export default function ProfileHelpPage() {
  const [feedback, setFeedback] = useState('')
  const [sent, setSent] = useState(false)

  const handleFeedback = (e: React.FormEvent) => {
    e.preventDefault()
    if (!feedback.trim()) return
    setSent(true)
    setFeedback('')
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-6 space-y-5">
      <Link
        href="/profile"
        className="inline-flex items-center gap-2 text-xs font-extrabold text-gray-700 hover:text-black"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Profile</span>
      </Link>

      <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-black text-amber-400 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-gray-900">Support, Safety & Standards</h1>
            <p className="text-xs text-gray-500">Masala Junction & FoodRush Kitchens</p>
          </div>
        </div>

        <div className="space-y-3 text-xs text-gray-600 leading-relaxed border-t border-gray-100 pt-4">
          <p>
            <strong className="text-gray-900">Fresh Preparation:</strong> Every order is cooked
            fresh upon confirmation with hygienic packaging.
          </p>
          <p>
            <strong className="text-gray-900">Delivery & Privacy:</strong> Your saved address is
            shared only with your assigned delivery partner to complete your order safely.
          </p>
          <p>
            <strong className="text-gray-900">Safety & Order Assistance:</strong> For urgent help
            with an active delivery, call your rider directly from the Your Orders screen or contact
            our kitchen desk at <span className="font-bold text-gray-900">+91 82525 68062</span>.
          </p>
        </div>

        <form onSubmit={handleFeedback} className="pt-3 border-t border-gray-100 space-y-3">
          <label className="block text-xs font-extrabold text-gray-900">Send Feedback</label>
          <textarea
            rows={3}
            value={feedback}
            onChange={e => setFeedback(e.target.value)}
            placeholder="Share your thoughts on food quality, delivery, or app experience..."
            className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-black"
          />
          {sent && (
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 p-3 rounded-xl">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Thank you! Your feedback has been recorded.</span>
            </div>
          )}
          <button
            type="submit"
            className="bg-black hover:bg-gray-800 text-white text-xs font-extrabold px-5 py-2.5 rounded-xl"
          >
            Submit Feedback
          </button>
        </form>
      </div>
    </div>
  )
}
