'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Lock, CheckCircle2 } from 'lucide-react'
import { createClient } from '../../../../lib/supabase/client'

const supabase = createClient()

export default function SecuritySettingsPage() {
  const router = useRouter()
  const [checkingAuth, setCheckingAuth] = useState(true)
  const [newPassword, setNewPassword] = useState('')
  const [updating, setUpdating] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    const checkAuth = async () => {
      try {
        const { data, error } = await supabase.auth.getUser()
        if (error || !data.user) {
          router.replace('/login')
          return
        }
      } catch {
        router.replace('/login')
      } finally {
        if (active) setCheckingAuth(false)
      }
    }

    void checkAuth()
    return () => { active = false }
  }, [router])

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault()
    setMsg('')
    setError('')

    if (newPassword.length < 6) {
      setError('Please enter at least 6 characters for your new password.')
      return
    }

    setUpdating(true)
    const { error: err } = await supabase.auth.updateUser({ password: newPassword })
    setUpdating(false)

    if (err) {
      setError(err.message)
      return
    }
    setNewPassword('')
    setMsg('Your password has been updated successfully.')
  }

  if (checkingAuth) {
    return <div className="max-w-xl mx-auto px-4 py-6 text-sm text-gray-500 dark:text-neutral-400">Checking account...</div>
  }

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
          <div className="w-11 h-11 rounded-2xl bg-black text-amber-400 flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-gray-900 dark:text-white">Account & Password</h1>
            <p className="text-xs text-gray-500 dark:text-neutral-400">Update your sign-in credentials</p>
          </div>
        </div>

        <form onSubmit={handleUpdate} className="space-y-4">
          <input
            type="password"
            minLength={6}
            value={newPassword}
            onChange={e => setNewPassword(e.target.value)}
            placeholder="New password (minimum 6 characters)"
            className="w-full border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-black"
          />

          {error && <p className="text-xs text-red-600 dark:text-red-300 bg-red-50 dark:bg-red-950/40 p-3 rounded-xl">{error}</p>}
          {msg && (
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 p-3 rounded-xl">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{msg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={updating}
            className="w-full bg-black hover:bg-gray-800 text-white text-xs font-extrabold py-3 rounded-xl transition"
          >
            {updating ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </div>
    </div>
  )
}
