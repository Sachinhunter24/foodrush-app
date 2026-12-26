import { NextRequest, NextResponse } from 'next/server'
import { userDb, authenticatedUser } from '@/lib/server/foodrush'

export const dynamic = 'force-dynamic'

const ADDRESS_FIELDS =
  'id,user_id,tag,label,address_line,pincode,latitude,longitude,is_default,updated_at'

const TAGS = ['Home', 'Office', 'Other'] as const

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status })
}

function validateAddress(body: any, partial = false) {
  const result: Record<string, any> = {}

  if (!partial || body.address_line !== undefined) {
    const value = String(body.address_line || '').trim()
    if (value.length < 5 || value.length > 500) {
      return { error: 'Enter a valid delivery address' }
    }
    result.address_line = value
  }

  if (!partial || body.pincode !== undefined) {
    const value = String(body.pincode || '').trim()
    if (!/^[0-9]{6}$/.test(value)) {
      return { error: 'Enter a valid 6-digit PIN code' }
    }
    result.pincode = value
  }

  if (!partial || body.tag !== undefined) {
    const value = String(body.tag || 'Home').trim()
    if (!TAGS.includes(value as any)) {
      return { error: 'Address type must be Home, Office or Other' }
    }
    result.tag = value
  }

  if (!partial || body.label !== undefined) {
    const value = String(body.label || body.tag || 'Home').trim()
    if (value.length < 1 || value.length > 40) {
      return { error: 'Address label must be 1–40 characters' }
    }
    result.label = value
  }

  if (!partial || body.latitude !== undefined || body.longitude !== undefined) {
    const lat = body.latitude == null ? null : Number(body.latitude)
    const lng = body.longitude == null ? null : Number(body.longitude)

    if ((lat === null) !== (lng === null)) {
      return { error: 'Both map coordinates must be provided together' }
    }

    if (
      (lat !== null && (!Number.isFinite(lat) || lat < -90 || lat > 90)) ||
      (lng !== null && (!Number.isFinite(lng) || lng < -180 || lng > 180))
    ) {
      return { error: 'Invalid map coordinates' }
    }

    result.latitude = lat
    result.longitude = lng
  }

  return { data: result }
}

async function setDefault(db: ReturnType<typeof userDb>, id: string) {
  const { error } = await db.rpc('foodrush_set_default_address', {
    p_address_id: id,
  })
  if (error) throw error
}

export async function GET(request: NextRequest) {
  try {
    const user = await authenticatedUser(request)
    if (!user) return fail('Authentication required', 401)

    const db = userDb(request)
    const { data, error } = await db
      .from('foodrush_customer_addresses')
      .select(ADDRESS_FIELDS)
      .eq('user_id', user.id)
      .order('is_default', { ascending: false })
      .order('updated_at', { ascending: false })

    if (error) throw error

    const addresses = data || []
    const defaultAddress = addresses.find((item) => item.is_default) || null

    return NextResponse.json({
      addresses,
      address: defaultAddress,
    })
  } catch (error: any) {
    console.error('Customer address GET failed:', error)
    return fail('Unable to load saved addresses', 500)
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await authenticatedUser(request)
    if (!user) return fail('Authentication required', 401)

    const body = await request.json()
    const validated = validateAddress(body)
    if ('error' in validated) return fail(validated.error || 'Invalid address data')

    const db = userDb(request)

    const { data: existing, error: listError } = await db
      .from('foodrush_customer_addresses')
      .select('id')
      .eq('user_id', user.id)
      .limit(1)

    if (listError) throw listError

    const makeDefault = body.is_default === true || !existing?.length

    const { data: created, error } = await db
      .from('foodrush_customer_addresses')
      .insert({
        ...validated.data,
        user_id: user.id,
        is_default: false,
        updated_at: new Date().toISOString(),
      })
      .select(ADDRESS_FIELDS)
      .single()

    if (error) throw error

    if (makeDefault) await setDefault(db, created.id)

    const { data: saved, error: fetchError } = await db
      .from('foodrush_customer_addresses')
      .select(ADDRESS_FIELDS)
      .eq('id', created.id)
      .eq('user_id', user.id)
      .single()

    if (fetchError) throw fetchError

    return NextResponse.json({ success: true, address: saved }, { status: 201 })
  } catch (error: any) {
    console.error('Customer address POST failed:', error)
    return fail('Unable to save delivery address', 500)
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await authenticatedUser(request)
    if (!user) return fail('Authentication required', 401)

    const body = await request.json()
    const id = String(body.id || '').trim()
    if (!id) return fail('Address ID is required')

    const db = userDb(request)
    const updates: Record<string, any> = {}

    const validated = validateAddress(body, true)
    if ('error' in validated) return fail(validated.error || 'Invalid address data')
    Object.assign(updates, validated.data)

    if (Object.keys(updates).length) {
      updates.updated_at = new Date().toISOString()

      const { data, error } = await db
        .from('foodrush_customer_addresses')
        .update(updates)
        .eq('id', id)
        .eq('user_id', user.id)
        .select(ADDRESS_FIELDS)
        .maybeSingle()

      if (error) throw error
      if (!data) return fail('Address not found', 404)
    }

    if (body.is_default === true) {
      await setDefault(db, id)
    }

    const { data: saved, error: fetchError } = await db
      .from('foodrush_customer_addresses')
      .select(ADDRESS_FIELDS)
      .eq('id', id)
      .eq('user_id', user.id)
      .maybeSingle()

    if (fetchError) throw fetchError
    if (!saved) return fail('Address not found', 404)

    return NextResponse.json({ success: true, address: saved })
  } catch (error: any) {
    console.error('Customer address PATCH failed:', error)
    return fail('Unable to update address', 500)
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await authenticatedUser(request)
    if (!user) return fail('Authentication required', 401)

    const body = await request.json()
    const id = String(body.id || '').trim()
    if (!id) return fail('Address ID is required')

    const db = userDb(request)

    const { data: target, error: findError } = await db
      .from('foodrush_customer_addresses')
      .select('id,is_default')
      .eq('id', id)
      .eq('user_id', user.id)
      .maybeSingle()

    if (findError) throw findError
    if (!target) return fail('Address not found', 404)

    const { error } = await db
      .from('foodrush_customer_addresses')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id)

    if (error) throw error

    let newDefault = null

    if (target.is_default) {
      const { data: remaining, error: listError } = await db
        .from('foodrush_customer_addresses')
        .select('id')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false })
        .limit(1)

      if (listError) throw listError

      if (remaining?.[0]) {
        await setDefault(db, remaining[0].id)
        newDefault = remaining[0].id
      }
    }

    return NextResponse.json({
      success: true,
      deleted_id: id,
      new_default_id: newDefault,
    })
  } catch (error: any) {
    console.error('Customer address DELETE failed:', error)
    return fail('Unable to delete address', 500)
  }
}
