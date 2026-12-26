'use client'

import { createClient } from '../../../lib/supabase/client'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Utensils, Mail, Lock, ArrowRight } from 'lucide-react'

const supabase = createClient()

export default function LoginPage() {
  const router = useRouter()
  const [mode, setMode] = useState<'LOGIN' | 'SIGNUP'>('LOGIN')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [infoMsg, setInfoMsg] = useState('')

  useEffect(() => {
    const callbackError = new URLSearchParams(window.location.search).get('error')
    if (callbackError === 'oauth_callback' || callbackError === 'oauth_exchange') {
      setErrorMsg('Google login complete nahi hua. Please dobara try karo.')
    }

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) router.push('/')
    })
  }, [router])

  const getNextPath = () => {
    const next = new URLSearchParams(window.location.search).get('next')
    return next && next.startsWith('/') && !next.startsWith('//')
      ? next
      : '/'
  }

  const handleGoogleLogin = async () => {
    setErrorMsg('')
    setInfoMsg('')
    setLoading(true)

    const callbackUrl = new URL('/auth/callback', window.location.origin)
    callbackUrl.searchParams.set('next', getNextPath())

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: callbackUrl.toString() },
    })

    if (error) {
      setLoading(false)
      setErrorMsg(error.message)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg('')
    setInfoMsg('')

    if (!email.trim() || password.length < 6) {
      setErrorMsg('Valid email aur kam se kam 6-character password daalo.')
      return
    }

    setLoading(true)
    if (mode === 'SIGNUP') {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      })
      setLoading(false)
      if (error) {
        setErrorMsg(error.message)
        return
      }
      if (data.session) {
        router.push(getNextPath())
        router.refresh()
      } else {
        setInfoMsg('Account ban gaya! Agar Confirm email ON hai toh inbox check karo, warna ab Login par switch karke login karo.')
        setMode('LOGIN')
      }
      return
    }

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })
    setLoading(false)
    if (error) {
      setErrorMsg(error.message)
      return
    }
    router.push(getNextPath())
    router.refresh()
  }

  return (
    <div className="min-h-[85vh] flex items-center justify-center px-5 py-12">
      <div className="bg-white rounded-3xl border border-gray-100 p-8 w-full max-w-md shadow-sm">
        <div className="inline-flex items-center justify-center w-12 h-12 bg-black rounded-2xl mb-5">
          <Utensils className="w-6 h-6 text-amber-400" />
        </div>
        <h1 className="text-2xl font-extrabold text-gray-900 mb-1">
          {mode === 'LOGIN' ? 'Welcome Back' : 'Create Account'}
        </h1>
        <p className="text-gray-500 text-sm mb-6">
          {mode === 'LOGIN'
            ? 'Apne email aur password se Masala Junction mein login karo.'
            : 'Naya customer account banao aur turant order place karo.'}
        </p>

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={loading}
          className="w-full flex items-center justify-center gap-3 border border-gray-200 hover:bg-gray-50 text-gray-800 font-bold py-3 rounded-xl text-sm transition mb-4 disabled:opacity-50"
        >
          <span className="font-extrabold text-base">G</span>
          Continue with Google
        </button>

        <div className="text-center text-xs text-gray-400 mb-4">OR CONTINUE WITH EMAIL</div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center border border-gray-200 rounded-xl px-3.5 py-2.5 bg-gray-50/50 focus-within:border-black focus-within:bg-white">
            <Mail className="w-4 h-4 text-gray-400 mr-2" />
            <input
              type="email"
              required
              placeholder="sachin@example.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="w-full bg-transparent text-sm font-semibold outline-none"
            />
          </div>

          <div className="flex items-center border border-gray-200 rounded-xl px-3.5 py-2.5 bg-gray-50/50 focus-within:border-black focus-within:bg-white">
            <Lock className="w-4 h-4 text-gray-400 mr-2" />
            <input
              type="password"
              required
              minLength={6}
              placeholder="Password (min 6 chars)"
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="w-full bg-transparent text-sm font-semibold outline-none"
            />
          </div>

          {errorMsg && <p className="text-xs text-red-600 bg-red-50 p-3 rounded-xl">{errorMsg}</p>}
          {infoMsg && <p className="text-xs text-emerald-700 bg-emerald-50 p-3 rounded-xl">{infoMsg}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 bg-black hover:bg-gray-800 text-white font-bold py-3 rounded-xl text-sm transition"
          >
            {loading
              ? mode === 'LOGIN' ? 'Logging in...' : 'Creating account...'
              : mode === 'LOGIN' ? 'Login' : 'Sign Up & Continue'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="mt-5 text-center">
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'LOGIN' ? 'SIGNUP' : 'LOGIN')
              setErrorMsg('')
              setInfoMsg('')
            }}
            className="text-xs font-semibold text-gray-600 hover:text-black"
          >
            {mode === 'LOGIN'
              ? "Account nahi hai? Naya Sign Up karo"
              : 'Pehle se account hai? Login karo'}
          </button>
        </div>
      </div>
    </div>
  )
}
