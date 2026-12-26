import 'server-only'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { createServerClient } from '@supabase/ssr'
import type { NextRequest } from 'next/server'

const url =
  process.env.SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL

const anonKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

export function adminDb() {
  if (!url || !serviceKey) {
    throw new Error('Server Supabase configuration is missing')
  }

  return createSupabaseClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export async function authenticatedUser(request: NextRequest) {
  if (!url || !anonKey) {
    throw new Error('Supabase public configuration is missing')
  }

  const authorization = request.headers.get('authorization')
  const bearer = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]

  if (bearer) {
    const db = createSupabaseClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const { data, error } = await db.auth.getUser(bearer)
    if (error || !data.user) return null
    return data.user
  }

  const cookieClient = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll() {},
    },
  })

  const { data, error } = await cookieClient.auth.getUser()
  if (error || !data.user) return null
  return data.user
}

export function userDb(request: NextRequest) {
  if (!url || !anonKey) {
    throw new Error('Supabase public configuration is missing')
  }

  const authorization = request.headers.get('authorization')
  const bearer = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]

  if (bearer) {
    return createSupabaseClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${bearer}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    })
  }

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll() {},
    },
  })
}

export async function hasRole(userId: string, roles: string[]) {
  const ownerId = process.env.FOODRUSH_OWNER_USER_ID
  if (ownerId && ownerId === userId && roles.includes('owner')) return true

  const db = adminDb()
  const { data, error } = await db
    .from('foodrush_user_roles')
    .select('role')
    .eq('user_id', userId)
    .eq('active', true)
    .in('role', roles)
    .limit(1)

  if (error) throw new Error('Could not verify account permissions')
  if (data?.length) return true

  // Compatibility with the existing profile roles used by the kitchen/rider apps.
  const { data: profile, error: profileError } = await db
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .maybeSingle()

  if (profileError) throw new Error('Could not verify account permissions')
  const profileRole = String(profile?.role || '').toLowerCase()
  const roleMap: Record<string, string[]> = {
    super_admin: ['owner', 'admin', 'kitchen', 'rider'],
    admin: ['admin', 'owner'],
    owner: ['owner', 'admin', 'kitchen', 'rider'],
    restaurant_partner: ['kitchen'],
    kitchen: ['kitchen'],
    rider: ['rider'],
  }
  return (roleMap[profileRole] || []).some((role) => roles.includes(role))
}

export function jsonError(message: string, status: number) {
  return Response.json({ success: false, error: message }, { status })
}

export function isValidPhone(phone: unknown): phone is string {
  return typeof phone === 'string' && /^[6-9]\d{9}$/.test(phone.replace(/\D/g, '').slice(-10))
}

export function isDeliveryOpen(now = new Date()) {
  const hour = Number(
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(now),
  )

  const open1 = Number(process.env.FOODRUSH_OPEN_1_START ?? 7)
  const close1 = Number(process.env.FOODRUSH_OPEN_1_END ?? 11)
  const open2 = Number(process.env.FOODRUSH_OPEN_2_START ?? 12)
  const close2 = Number(process.env.FOODRUSH_OPEN_2_END ?? 15)

  return (hour >= open1 && hour < close1) || (hour >= open2 && hour < close2)
}
