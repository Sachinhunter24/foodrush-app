'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, CalendarClock, CheckCircle2 } from 'lucide-react'

export default function MealPlanPage() {
  const [active, setActive] = useState(true)
  const [frequency, setFrequency] = useState('Mon – Fri (Weekdays)')
  const [mealTime, setMealTime] = useState('Lunch (12:30 PM – 1:30 PM)')
  const [kitchenChoice, setKitchenChoice] = useState('Masala Junction & Partner Kitchens')
  const [monthlyBudget, setMonthlyBudget] = useState('3500')
  const [savedMsg, setSavedMsg] = useState('')

  useEffect(() => {
    try {
      const raw = localStorage.getItem('foodrush_meal_plan')
      if (raw) {
        const parsed = JSON.parse(raw)
        if (typeof parsed.active === 'boolean') setActive(parsed.active)
        if (parsed.frequency) setFrequency(parsed.frequency)
        if (parsed.mealTime) setMealTime(parsed.mealTime)
        if (parsed.kitchenChoice) setKitchenChoice(parsed.kitchenChoice)
        if (parsed.monthlyBudget) setMonthlyBudget(parsed.monthlyBudget)
      }
    } catch {
      // Ignore parse error
    }
  }, [])

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    localStorage.setItem(
      'foodrush_meal_plan',
      JSON.stringify({ active, frequency, mealTime, kitchenChoice, monthlyBudget })
    )
    setSavedMsg('Your monthly meal schedule and budget preferences have been saved.')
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

      <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-black text-amber-400 flex items-center justify-center">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-gray-900">Monthly Meal Schedule</h1>
              <p className="text-xs text-gray-500">
                Set regular daily meals within your monthly budget
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActive(!active)}
            className={`px-3 py-1.5 rounded-full text-xs font-extrabold transition ${
              active ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600'
            }`}
          >
            {active ? 'Active' : 'Paused'}
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-gray-600 mb-1">Delivery Days</label>
            <select
              value={frequency}
              onChange={e => setFrequency(e.target.value)}
              className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm bg-white outline-none focus:border-black"
            >
              <option>Mon – Fri (Weekdays)</option>
              <option>Mon – Sat (6 Days a Week)</option>
              <option>All 7 Days (Daily)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-600 mb-1">Preferred Meal Window</label>
            <select
              value={mealTime}
              onChange={e => setMealTime(e.target.value)}
              className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm bg-white outline-none focus:border-black"
            >
              <option>Lunch (12:30 PM – 1:30 PM)</option>
              <option>Dinner (8:00 PM – 9:00 PM)</option>
              <option>Lunch & Dinner Combo</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-600 mb-1">Kitchen Preference</label>
            <select
              value={kitchenChoice}
              onChange={e => setKitchenChoice(e.target.value)}
              className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm bg-white outline-none focus:border-black"
            >
              <option>Masala Junction Only</option>
              <option>Masala Junction & Partner Kitchens</option>
              <option>Curated Rotating Thali Menu</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-600 mb-1">Monthly Budget Cap (₹)</label>
            <input
              type="number"
              value={monthlyBudget}
              onChange={e => setMonthlyBudget(e.target.value)}
              className="w-full border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-black"
            />
          </div>

          {savedMsg && (
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 p-3 rounded-xl">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedMsg}</span>
            </div>
          )}

          <button
            type="submit"
            className="w-full bg-black hover:bg-gray-800 text-white text-xs font-extrabold py-3 rounded-xl transition"
          >
            Save Meal Schedule
          </button>
        </form>
      </div>
    </div>
  )
}
