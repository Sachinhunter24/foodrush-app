'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, CheckCircle2, AlertCircle, Camera, Trash2 } from 'lucide-react'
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
  const [msgIsError, setMsgIsError] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setAvatarPreview(getStoredAvatar())

    const load = async () => {
      try {
        const { data, error: authLoadError } = await supabase.auth.getUser()
        if (authLoadError) throw authLoadError
        const user = data?.user ?? null
        if (!user) {
          router.push('/login')
          return
        }
        setUserId(user.id)
        setEmail(user.email || '')

        const { data: profile, error: profileLoadError } = await supabase
          .from('profiles')
          .select('full_name, phone')
          .eq('id', user.id)
          .maybeSingle()

        if (profileLoadError) throw profileLoadError

        if (profile) {
          setFullName(profile.full_name || '')
          setPhone(profile.phone || '')
        }
      } catch (error) {
        setMsg(error instanceof Error ? error.message : 'Unable to load your profile. Please try again.')
        setMsgIsError(true)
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
      setMsgIsError(false)
    }
    reader.readAsDataURL(file)
  }

  const handleRemovePhoto = () => {
    setAvatarPreview('')
    saveStoredAvatar('')
    setMsg('Switched back to circular initial avatar.')
    setMsgIsError(false)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!userId || saving) return

    const cleanName = fullName.trim()
    const digits = phone.replace(/\D/g, '')
    const cleanPhone = digits.length === 12 && digits.startsWith('91')
      ? digits.slice(2)
      : digits

    if (cleanName.length < 2 || cleanName.length > 80) {
      setMsg('Please enter your name (2–80 characters).')
      setMsgIsError(true)
      return
    }

    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setMsg('Please enter a valid 10-digit Indian mobile number.')
      setMsgIsError(true)
      return
    }

    setSaving(true)
    setMsg('')

    try {
      const { error: authError } = await supabase.auth.updateUser({
        data: { full_name: cleanName },
      })

      if (authError) throw authError

      const { data: updatedProfile, error: profileError } = await supabase
        .from('profiles')
        .update({
          full_name: cleanName,
          phone: cleanPhone,
        })
        .eq('id', userId)
        .select('id')
        .maybeSingle()

      if (profileError) throw profileError
      if (!updatedProfile) {
        throw new Error('Customer profile record nahi mila. Please support se contact karo.')
      }

      setFullName(cleanName)
      setPhone(cleanPhone)
      setMsg('Your profile details have been saved successfully.')
      setMsgIsError(false)
    } catch (error) {
      setMsg(error instanceof Error ? error.message : 'Profile save nahi hua. Please try again.')
      setMsgIsError(true)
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
                required
                inputMode="numeric"
                maxLength={13}
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder="10-digit mobile number"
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
              <div className={`flex items-center gap-2 text-xs font-semibold p-3 rounded-xl ${
                msgIsError
                  ? 'text-red-700 bg-red-50 dark:text-red-300 dark:bg-red-950/40'
                  : 'text-emerald-700 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-950/40'
              }`}>
                {msgIsError
                  ? <AlertCircle className="w-4 h-4 shrink-0" />
                  : <CheckCircle2 className="w-4 h-4 shrink-0" />}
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
