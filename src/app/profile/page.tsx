'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  ChevronRight,
  Wallet,
  CreditCard,
  Building2,
  ClipboardList,
  MapPin,
  Moon,
  Sun,
  Settings,
  LogOut,
  Users,
} from 'lucide-react'
import { createClient } from '../../../lib/supabase/client'
import {
  applyThemeMode,
  getInitialLetter,
  getStoredAvatar,
  getStoredThemeMode,
  ThemeMode,
} from '../../lib/themeEngine'
import { loadLocalAddresses } from '../../lib/addressBook'

const supabase = createClient()

function ProfileSkeleton() {
  return (
    <div className="max-w-2xl mx-auto px-4 py-6 space-y-5 animate-pulse">
      <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-gray-100 dark:border-neutral-800 p-5 flex items-center gap-4">
        <div className="w-14 h-14 rounded-full bg-gray-200 dark:bg-neutral-800 shrink-0" />
        <div className="flex-1 space-y-2.5">
          <div className="h-4 w-44 rounded-lg bg-gray-200 dark:bg-neutral-800" />
          <div className="h-3 w-56 rounded-lg bg-gray-100 dark:bg-neutral-800/80" />
          <div className="h-3 w-24 rounded-lg bg-amber-100/80 dark:bg-neutral-800" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="h-24 rounded-2xl bg-white dark:bg-neutral-900 border border-gray-100 dark:border-neutral-800 p-4 space-y-2">
          <div className="w-5 h-5 rounded-md bg-gray-200 dark:bg-neutral-800" />
          <div className="h-3.5 w-24 rounded bg-gray-200 dark:bg-neutral-800" />
          <div className="h-2.5 w-16 rounded bg-gray-100 dark:bg-neutral-800/80" />
        </div>
        <div className="h-24 rounded-2xl bg-white dark:bg-neutral-900 border border-gray-100 dark:border-neutral-800 p-4 space-y-2">
          <div className="w-5 h-5 rounded-md bg-gray-200 dark:bg-neutral-800" />
          <div className="h-3.5 w-24 rounded bg-gray-200 dark:bg-neutral-800" />
          <div className="h-2.5 w-16 rounded bg-gray-100 dark:bg-neutral-800/80" />
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-gray-100 dark:border-neutral-800 divide-y divide-gray-100 dark:divide-neutral-800 overflow-hidden">
        {[1, 2, 3].map(row => (
          <div key={row} className="px-4 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-gray-200 dark:bg-neutral-800" />
              <div className="h-3.5 w-32 rounded bg-gray-200 dark:bg-neutral-800" />
            </div>
            <div className="h-5 w-12 rounded-full bg-gray-100 dark:bg-neutral-800" />
          </div>
        ))}
      </div>
    </div>
  )
}

export default function ProfilePage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [addressCount, setAddressCount] = useState(0)
  const [themeMode, setThemeMode] = useState<ThemeMode>('light')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const initialMode = getStoredThemeMode()
    setThemeMode(initialMode)
    applyThemeMode(initialMode)
    setAvatarUrl(getStoredAvatar())

    const loadProfile = async () => {
      try {
        const { data } = await supabase.auth.getUser()
        const user = data?.user ?? null
        if (!user) {
          router.push('/login')
          return
        }
        setEmail(user.email || '')
        const metadataName =
          typeof user.user_metadata?.full_name === 'string'
            ? user.user_metadata.full_name
            : typeof user.user_metadata?.name === 'string'
              ? user.user_metadata.name
              : ''

        const localAddrs = loadLocalAddresses(user.id)
        setAddressCount(localAddrs.length)

        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('full_name, phone')
          .eq('id', user.id)
          .maybeSingle()

        if (profileError) {
          console.error('Profile load failed:', profileError.message)
        }

        setFullName(profile?.full_name?.trim() || metadataName)
        setPhone(profile?.phone || '')
      } catch {
        // Ignore transient network errors
      } finally {
        setLoading(false)
      }
    }

    void loadProfile()
  }, [router])

  const handleToggleTheme = () => {
    const nextMode: ThemeMode = themeMode === 'dark' ? 'light' : 'dark'
    setThemeMode(nextMode)
    applyThemeMode(nextMode)
  }

  const handleSignOut = async () => {
    try {
      await supabase.auth.signOut()
    } catch {
      // Ignore network error during sign out
    }
    router.push('/login')
    router.refresh()
  }

  if (loading) {
    return <ProfileSkeleton />
  }

  const circleLetter = getInitialLetter(fullName, email)

  const NavRow = ({
    icon: Icon,
    label,
    href,
    badge,
    rightText,
    danger = false,
    onClick,
  }: {
    icon: React.ComponentType<{ className?: string }>
    label: string
    href?: string
    badge?: string
    rightText?: string
    danger?: boolean
    onClick?: () => void
  }) => {
    const inner = (
      <div
        className={`w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left transition ${
          danger
            ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-50/60 dark:hover:bg-rose-950/30'
            : 'text-gray-800 dark:text-neutral-100 hover:bg-gray-50 dark:hover:bg-neutral-800/70'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
              danger
                ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400'
                : 'bg-gray-100 dark:bg-neutral-800 text-gray-700 dark:text-neutral-200'
            }`}
          >
            <Icon className="w-4 h-4" />
          </div>
          <span className="text-sm font-semibold truncate">{label}</span>
          {badge && (
            <span className="px-2 py-0.5 text-[10px] font-extrabold rounded-md bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-300 uppercase shrink-0">
              {badge}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {rightText && (
            <span className="text-xs font-medium text-gray-500 dark:text-neutral-400">
              {rightText}
            </span>
          )}
          <ChevronRight className="w-4 h-4 text-gray-400 dark:text-neutral-500" />
        </div>
      </div>
    )

    if (href) {
      return (
        <Link href={href} className="block">
          {inner}
        </Link>
      )
    }

    return (
      <button type="button" onClick={onClick} className="w-full block">
        {inner}
      </button>
    )
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 space-y-5">
      {/* Top Profile Card */}
      <Link
        href="/profile/edit"
        className="bg-white dark:bg-neutral-900 rounded-3xl border border-gray-100 dark:border-neutral-800 p-5 shadow-sm flex items-center justify-between gap-4 hover:border-gray-200 dark:hover:border-neutral-700 transition"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-14 h-14 rounded-full bg-black dark:bg-amber-400 text-amber-400 dark:text-black font-extrabold text-xl flex items-center justify-center overflow-hidden shrink-0 shadow">
            {avatarUrl ? (
              <img src={avatarUrl} alt={fullName || email} className="w-full h-full object-cover" />
            ) : (
              <span>{circleLetter}</span>
            )}
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-extrabold text-gray-900 dark:text-white truncate">
              {fullName || 'Masala Junction Guest'}
            </h1>
            <p className="text-xs text-gray-500 dark:text-neutral-400 truncate">{email}</p>
            {phone && (
              <p className="text-xs text-gray-500 dark:text-neutral-400 mt-0.5">
                {phone}
              </p>
            )}
            <span className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-400">
              <span>Edit profile & photo</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-gray-400 dark:text-neutral-500 shrink-0" />
      </Link>

      {/* Wallet & Meal Card */}
      <div className="grid grid-cols-2 gap-2.5">
        <Link
          href="/profile/wallet"
          className="bg-white dark:bg-neutral-900 rounded-2xl border border-gray-100 dark:border-neutral-800 p-3.5 text-left shadow-sm hover:border-gray-200 transition"
        >
          <Wallet className="w-4 h-4 text-gray-800 dark:text-neutral-200 mb-2" />
          <div className="text-xs font-extrabold text-gray-900 dark:text-white">Chakho Money</div>
          <div className="text-[11px] text-gray-500 dark:text-neutral-400 mt-0.5">Meal wallet</div>
        </Link>

        <Link
          href="/profile/wallet?tab=card"
          className="bg-white dark:bg-neutral-900 rounded-2xl border border-gray-100 dark:border-neutral-800 p-3.5 text-left shadow-sm hover:border-gray-200 transition"
        >
          <CreditCard className="w-4 h-4 text-gray-800 dark:text-neutral-200 mb-2" />
          <div className="flex items-center gap-1">
            <span className="text-xs font-extrabold text-gray-900 dark:text-white truncate">
              Meal Card
            </span>
            <span className="px-1.5 py-0.2 text-[9px] font-extrabold rounded bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-300">
              NEW
            </span>
          </div>
          <div className="text-[11px] text-gray-500 dark:text-neutral-400 mt-0.5">Meal pass</div>
        </Link>
      </div>

      {/* Orders & Real Switch Toggle for Light / Dark Mode */}
      <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-gray-100 dark:border-neutral-800 shadow-sm overflow-hidden divide-y divide-gray-100 dark:divide-neutral-800">
        <div className="px-4 py-2.5 bg-gray-50/70 dark:bg-neutral-950/60 text-[11px] font-extrabold uppercase tracking-wider text-gray-400">
          Orders & Display
        </div>

        <NavRow icon={ClipboardList} label="Your orders" href="/orders" />

        <NavRow
          icon={MapPin}
          label="Address Book"
          rightText={addressCount > 0 ? `${addressCount} saved` : 'Add address'}
          href="/profile/addresses"
        />

        <div className="w-full px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gray-100 dark:bg-neutral-800 text-gray-800 dark:text-amber-400 flex items-center justify-center shrink-0">
              {themeMode === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </div>
            <div>
              <div className="text-sm font-semibold text-gray-800 dark:text-neutral-100">
                {themeMode === 'dark' ? 'Dark Mode' : 'Light Mode'}
              </div>
              <div className="text-[11px] text-gray-400 dark:text-neutral-500">
                Tap switch to toggle Light / Dark
              </div>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={themeMode === 'dark'}
            aria-label="Toggle Dark or Light Mode"
            onClick={handleToggleTheme}
            className={`relative inline-flex h-7 w-13 items-center rounded-full p-1 transition-colors duration-200 focus:outline-none ${
              themeMode === 'dark' ? 'bg-amber-400 justify-end' : 'bg-gray-300 justify-start'
            }`}
          >
            <span className="h-5 w-5 rounded-full bg-white shadow-md block transition-transform duration-200" />
          </button>
        </div>
      </div>

      {/* Enterprise Section (Coming Soon) */}
      <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-gray-100 dark:border-neutral-800 shadow-sm overflow-hidden divide-y divide-gray-100 dark:divide-neutral-800">
        <div className="px-4 py-2.5 bg-gray-50/70 dark:bg-neutral-950/60 text-[11px] font-extrabold uppercase tracking-wider text-gray-400">
          Chakho For Enterprise
        </div>
        <NavRow
          icon={Building2}
          label="For employers"
          badge="Coming Soon"
          href="/profile/enterprise?role=employer"
        />
        <NavRow
          icon={Users}
          label="For employees"
          badge="Coming Soon"
          href="/profile/enterprise?role=employee"
        />
      </div>

      {/* Account & Session */}
      <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-gray-100 dark:border-neutral-800 shadow-sm overflow-hidden divide-y divide-gray-100 dark:divide-neutral-800">
        <NavRow icon={Settings} label="Account & password settings" href="/profile/security" />
        <NavRow icon={LogOut} label="Log out" onClick={handleSignOut} danger />
      </div>
    </div>
  )
}
