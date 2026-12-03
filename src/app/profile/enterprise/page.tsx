'use client'

import Link from 'next/link'
import { ArrowLeft, Building2, Users, Sparkles } from 'lucide-react'

export default function EnterpriseComingSoonPage() {
  return (
    <div className="max-w-xl mx-auto px-4 py-6 space-y-5">
      <Link
        href="/profile"
        className="inline-flex items-center gap-2 text-xs font-extrabold text-gray-700 dark:text-neutral-300 hover:text-black dark:hover:text-white"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Profile</span>
      </Link>

      <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-gray-100 dark:border-neutral-800 p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-black dark:bg-amber-400 text-amber-400 dark:text-black flex items-center justify-center">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-extrabold text-gray-900 dark:text-white">
                FoodRush For Enterprise
              </h1>
              <span className="px-2 py-0.5 text-[10px] font-extrabold rounded-md bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-300 uppercase">
                Coming Soon
              </span>
            </div>
            <p className="text-xs text-gray-500 dark:text-neutral-400">
              Employer & employee meal programs are under development
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-4 rounded-2xl bg-gray-50 dark:bg-neutral-800/60 border border-gray-200 dark:border-neutral-700 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-extrabold text-gray-900 dark:text-white">
              <Building2 className="w-4 h-4 text-amber-600" />
              <span>For Employers</span>
            </div>
            <p className="text-xs text-gray-500 dark:text-neutral-400">
              Coming Soon — Team meal sponsorship and monthly budget controls.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-gray-50 dark:bg-neutral-800/60 border border-gray-200 dark:border-neutral-700 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-extrabold text-gray-900 dark:text-white">
              <Users className="w-4 h-4 text-amber-600" />
              <span>For Employees</span>
            </div>
            <p className="text-xs text-gray-500 dark:text-neutral-400">
              Coming Soon — Employee meal allowance and daily lunch workflow.
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 flex items-center gap-2.5 text-xs text-amber-950 dark:text-amber-200">
          <Sparkles className="w-4 h-4 shrink-0 text-amber-600" />
          <span>
            Right now, you can save multiple addresses in <strong>Address Book</strong> and use them
            directly during regular order placement.
          </span>
        </div>
      </div>
    </div>
  )
}
