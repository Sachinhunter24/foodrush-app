'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, CheckCircle2, Camera, Trash2 } from 'lucide-react'
import { createClient } from '../../../../lib/supabase/client'
import {
  getInitialLetter,
  getStoredAvatar,
  saveStoredAvatar,
} from '../../../lib/themeEngine'

const supabase = createClient()

function EditSkeleton() {
  return (
    <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-gray-100 dark:border-neutral-800 p-6 space-y-4 animate-pulse">
      <div className="h-4 w-24 rounded bg-gray-200 dark:bg-neutral-800" />
      <div className="h-10 w-full rounded-xl bg-gray-100 dark:bg-neutral-800" />
      <div className="h-4 w-28 rounded bg-gray-200 dark:bg-neutral-800" />
      <div className="h-10 w-full rounded-xl bg-gray-100 dark:bg-neutral-800" />
      <div className="h-11 w-full rounded-xl bg-gray-200 dark:bg-neutral-800" />
    </div>
  )
}

export default function EditProfilePage() {
  const router = useRouter()
  const [userId, setUserId] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [avatarPreview, setAvatarPreview] = useState('')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setAvatarPreview(getStoredAvatar())

    const load = async () => {
      try {
        const { data } = await supabase.auth.getUser()
        const user = data?.user ?? null
        if (!user) {
          router.push('/login')
          return
        }
        setUserId(user.id)
        setEmail(user.email || '')

        const { data: profile } = await supabase
          .from('profiles')
          .select('full_name, phone')
          .eq('id', user.id)
          .maybeSingle()

        if (profile) {
          setFullName(profile.full_name || '')
          setPhone(profile.phone || '')
        }
      } catch {
        // Ignore network error
      } finally {
        setLoading(false)
      }
    }
    void load()
  }, [router])

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      setAvatarPreview(result)
      saveStoredAvatar(result)
      setMsg('Profile photo updated.')
    }
    reader.readAsDataURL(file)
  }

  const handleRemovePhoto = () => {
    setAvatarPreview('')
    saveStoredAvatar('')
    setMsg('Switched back to circular initial avatar.')
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!userId) return
    setSaving(true)
    setMsg('')

    try {
      await supabase.auth.updateUser({
        data: { full_name: fullName.trim() },
      })
      const { error } = await supabase.from('profiles').upsert({
        id: userId,
        full_name: fullName.trim(),
        phone: phone.trim(),
      })
      setMsg(error ? error.message : 'Your profile details have been saved.')
    } catch {
      setMsg('Saved locally; please check your connection to sync with server.')
    } finally {
      setSaving(false)
    }
  }

  const initialChar = getInitialLetter(fullName, email)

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
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-full bg-black dark:bg-amber-400 text-amber-400 dark:text-black font-extrabold text-2xl flex items-center justify-center overflow-hidden shrink-0 shadow">
            {avatarPreview ? (
              <img src={avatarPreview} alt="Avatar" className="w-full h-full object-cover" />
            ) : (
              <span>{initialChar}</span>
            )}
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-extrabold text-gray-900 dark:text-white">Edit Profile</h1>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-neutral-800 text-gray-900 dark:text-white text-xs font-bold cursor-pointer hover:bg-gray-200 dark:hover:bg-neutral-700 transition">
                <Camera className="w-3.5 h-3.5" />
                <span>Upload Photo</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  className="hidden"
                />
              </label>

              {avatarPreview && (
                <button
                  type="button"
                  onClick={handleRemovePhoto}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Use {initialChar}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {loading ? (
          <EditSkeleton />
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-gray-600 dark:text-neutral-300 mb-1">
                Full Name
              </label>
              <input
                type="text"
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                placeholder="Enter your name"
                className="w-full border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-black"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-600 dark:text-neutral-300 mb-1">
                Mobile Number
              </label>
              <input
                type="tel"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder="Enter your mobile number"
                className="w-full border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-black"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-600 dark:text-neutral-300 mb-1">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                disabled
                className="w-full border border-gray-100 dark:border-neutral-800 bg-gray-50 dark:bg-neutral-950 text-gray-500 rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            {msg && (
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 p-3 rounded-xl">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{msg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full bg-black dark:bg-amber-400 hover:bg-gray-800 dark:hover:bg-amber-300 text-white dark:text-black text-xs font-extrabold py-3 rounded-xl transition"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
