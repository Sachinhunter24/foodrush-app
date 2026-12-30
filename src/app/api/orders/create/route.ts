import { NextRequest } from 'next/server'
import { createHash } from 'crypto'
import {
  adminDb,
  authenticatedUser,
  isValidPhone,
  jsonError,
} from '@/lib/server/foodrush'
import { getVaultSecret } from '@/lib/vault'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type IncomingItem = { id?: string; name?: string; price?: number; qty?: number }

async function ensureInitialPaymentAttempt(db: ReturnType<typeof adminDb>, order: {
  id: string
  razorpay_order_id: string | null
  total_amount: number | string
  idempotency_key?: string | null
}) {
  if (!order.razorpay_order_id) return

  const { error } = await db.rpc('chakho_record_payment_attempt', {
    p_order_id: order.id,
    p_gateway_order_id: order.razorpay_order_id,
    p_gateway_payment_id: null,
    p_amount: Number(order.total_amount),
    p_status: 'CREATED',
    p_failure_code: null,
    p_failure_description: null,
    p_idempotency_key: order.idempotency_key ?? null,
  })

  if (error) {
    console.error('Initial payment attempt ledger write failed:', error.message)
    throw new Error('Payment attempt could not be recorded')
  }
}

async function getOptionalVaultSecret(name: string): Promise<string | null> {
  try {
    const value = await getVaultSecret(name)
    if (!value || value.startsWith('REPLACE_WITH_')) return null
    return value
  } catch (error) {
    console.error(`Optional payment configuration unavailable: ${name}`)
    return null
  }
}

function customerOrderSummary(order: any) {
  return {
    id: order.id,
    order_code: order.order_code,
    status: order.status,
    payment_status: order.payment_status,
    payment_method: order.payment_method,
    item_total: order.item_total,
    delivery_fee: order.delivery_fee,
    total_amount: order.total_amount,
    created_at: order.created_at,
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await authenticatedUser(request)
    if (!user) return jsonError('Please sign in before placing an order.', 401)

    const body = await request.json()
    const phone = String(body.accountPhone ?? '').replace(/\D/g, '').slice(-10)
    const customerName = String(body.customerName ?? '').trim()
    const addressId = String(body.addressId ?? body.address_id ?? '').trim()
    const restaurantId = String(body.restaurantId ?? '').trim()
    const paymentMethod = String(body.paymentMethod ?? '').toUpperCase()
    const idempotencyKey = String(body.idempotencyKey ?? request.headers.get('x-idempotency-key') ?? '').trim()
    const incomingItems = body.items as IncomingItem[]

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(addressId)) {
      return jsonError('Choose a saved delivery address before checkout.', 400)
    }

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(restaurantId)) {
      return jsonError('Choose a valid restaurant before checkout.', 400)
    }

    const db = adminDb()
    const { data: restaurant, error: restaurantError } = await db
      .from('restaurants')
      .select('id,is_active,delivery_fee,free_delivery_above')
      .eq('id', restaurantId)
      .maybeSingle()

    if (restaurantError) {
      console.error('Checkout restaurant lookup failed:', restaurantError.message)
      return jsonError('Could not verify the restaurant. Please retry.', 503)
    }
    if (!restaurant || !restaurant.is_active) {
      return jsonError('This restaurant is not accepting orders right now.', 409)
    }

    const { data: savedAddress, error: addressLookupError } = await db
      .from('foodrush_customer_addresses')
      .select('id,user_id,address_line,pincode,latitude,longitude')
      .eq('id', addressId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (addressLookupError) {
      console.error('Checkout address lookup failed:', addressLookupError.message)
      return jsonError('Could not verify your delivery address. Please retry.', 503)
    }
    if (!savedAddress) return jsonError('This delivery address does not belong to your account.', 403)

    const address = savedAddress.address_line
    const pincode = savedAddress.pincode

    if (!isValidPhone(phone)) return jsonError('Enter a valid 10-digit mobile number.', 400)
    if (!customerName || customerName.length > 100) return jsonError('Enter a valid customer name.', 400)
    if (!/^\d{6}$/.test(pincode)) return jsonError('Enter a valid delivery PIN code.', 400)
    if (!['COD', 'UPI'].includes(paymentMethod)) return jsonError('Choose COD or UPI payment.', 400)
    if (!/^[a-zA-Z0-9_-]{12,100}$/.test(idempotencyKey)) return jsonError('Checkout session is invalid. Please retry.', 400)
    if (!Array.isArray(incomingItems) || incomingItems.length < 1 || incomingItems.length > 30 ||
        incomingItems.some((item) => !item || typeof item !== 'object' || Array.isArray(item))) {
      return jsonError('Your cart is empty or contains invalid items.', 400)
    }

    const normalizedAddress = address.trim()
    if (normalizedAddress.length < 5 || normalizedAddress.length > 500) {
      return jsonError('Enter a complete delivery address.', 400)
    }

    const latitude = savedAddress.latitude ?? null
    const longitude = savedAddress.longitude ?? null
    if (
      (latitude !== null && (!Number.isFinite(Number(latitude)) || Number(latitude) < -90 || Number(latitude) > 90)) ||
      (longitude !== null && (!Number.isFinite(Number(longitude)) || Number(longitude) < -180 || Number(longitude) > 180)) ||
      ((latitude === null) !== (longitude === null))
    ) {
      return jsonError('Delivery map coordinates are invalid.', 400)
    }

    const normalizedItems = incomingItems
      .map((item) => ({ id: String(item.id ?? '').trim(), qty: Number(item.qty), price: Number(item.price) }))
      .sort((a, b) => a.id.localeCompare(b.id))
    const checkoutFingerprint = createHash('sha256').update(JSON.stringify({
      restaurantId,
      userId: user.id,
      phone,
      customerName,
      pincode,
      paymentMethod,
      address: normalizedAddress,
      items: normalizedItems,
      latitude,
      longitude,
    })).digest('hex')

    // Reuse an existing idempotent order before applying new-order eligibility.
    const { data: existing, error: existingError } = await db
      .from('chakho_orders')
      .select('*')
      .eq('auth_user_id', user.id)
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle()

    if (existingError) {
      console.error('Idempotency lookup failed:', existingError.message)
      return jsonError('Could not verify your checkout session. Please retry.', 500)
    }

    if (existing) {
      if (existing.checkout_fingerprint && existing.checkout_fingerprint !== checkoutFingerprint) {
        return jsonError('This checkout reference belongs to a different cart or delivery request. Refresh your cart and retry.', 409)
      }
      if (existing.payment_status === 'PAID') {
        return Response.json({ success: true, duplicate: true, alreadyPaid: true, order: customerOrderSummary(existing), razorpay: null, razorpayOrder: null })
      }
      if (existing.payment_method === 'UPI') {
        await ensureInitialPaymentAttempt(db, existing)
      }

      const existingKeyId = existing.razorpay_order_id
        ? await getOptionalVaultSecret('razorpay_key_id')
        : null

      return Response.json({
        success: true,
        duplicate: true,
        order: customerOrderSummary(existing),
        razorpay: existing.razorpay_order_id && existingKeyId
          ? {
              keyId: existingKeyId,
              amountPaise: Number(existing.total_amount) * 100,
              currency: 'INR',
              razorpayOrderId: existing.razorpay_order_id,
            }
          : null,
        razorpayOrder: existing.razorpay_order_id
          ? { id: existing.razorpay_order_id, amount: Number(existing.total_amount) * 100, currency: 'INR' }
          : null,
      })
    }

    let existingIntent: any = null

    if (paymentMethod === 'UPI') {
      const { data, error } = await db
        .from('chakho_checkout_intents')
        .select('*')
        .eq('auth_user_id', user.id)
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle()

      if (error) {
        console.error('Checkout intent lookup failed:', error.message)
        return jsonError('Could not verify your payment session. Please retry.', 503)
      }

      existingIntent = data

      if (existingIntent) {
        if (existingIntent.checkout_fingerprint !== checkoutFingerprint) {
          return jsonError('This checkout reference belongs to a different cart or delivery request. Refresh your cart and retry.', 409)
        }

        if (existingIntent.status === 'CREATED') {
          const keyId = await getOptionalVaultSecret('razorpay_key_id')
          if (!keyId) return jsonError('Online payment is temporarily unavailable.', 503)

          return Response.json({
            success: true,
            duplicate: true,
            order: null,
            razorpay: {
              keyId,
              amountPaise: Number(existingIntent.total_amount) * 100,
              currency: 'INR',
              razorpayOrderId: existingIntent.razorpay_order_id,
            },
            razorpayOrder: {
              id: existingIntent.razorpay_order_id,
              amount: Number(existingIntent.total_amount) * 100,
              currency: 'INR',
            },
          })
        }

        if (existingIntent.status !== 'FAILED') {
          return jsonError('Your previous payment is being processed. Please check your orders before retrying.', 409)
        }
      }
    }

    const allowedPins = (process.env.FOODRUSH_ALLOWED_PINCODES || '831001,831002,831005,831013')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean)

    if (!allowedPins.includes(pincode)) {
      return jsonError("We're expanding our delivery coverage. We'll be available in your area soon!", 400)
    }

    // COD is available only after at least one successfully paid online order.
    if (paymentMethod === 'COD') {
      const { count, error: historyError } = await db
        .from('chakho_orders')
        .select('id', { count: 'exact', head: true })
        .eq('auth_user_id', user.id)
        .eq('payment_status', 'PAID')
        .eq('payment_method', 'UPI')

      if (historyError) {
        console.error('COD eligibility check failed:', historyError.message)
        return jsonError('Unable to verify COD eligibility. Please use online payment or try again.', 503)
      }

      if (!count || count < 1) {
        return jsonError('Cash on Delivery is available after your first successful online order. Please pay online for your first order.', 403)
      }
    }

    const ids = [...new Set(incomingItems.map((item) => String(item.id ?? '').trim()))]
    if (ids.some((id) => !id) || ids.length !== incomingItems.length) {
      return jsonError('Cart contains invalid or duplicate items.', 400)
    }

    const { data: menuRows, error: menuError } = await db
      .from('menu_items')
      .select('id,name,price,is_available')
      .eq('restaurant_id', restaurantId)
      .in('id', ids)

    if (menuError) return jsonError('Menu validation is temporarily unavailable.', 503)
    if (!menuRows || menuRows.length !== ids.length) {
      return jsonError('One or more menu items are no longer available. Please refresh your menu.', 409)
    }

    const menu = new Map(menuRows.map((row) => [row.id, row]))
    const verifiedItems = []

    for (const item of incomingItems) {
      const id = String(item.id)
      const row = menu.get(id)
      const qty = Number(item.qty)

      if (!row || !row.is_available) return jsonError('An item in your cart is currently unavailable.', 409)
      if (!Number.isInteger(qty) || qty < 1 || qty > 20) return jsonError('Item quantity must be between 1 and 20.', 400)
      const serverPrice = Number(row.price)
      if (!Number.isSafeInteger(serverPrice) || serverPrice < 0) {
        console.error('Invalid menu price configured for item:', id)
        return jsonError('A menu item has an invalid price. Please contact the kitchen.', 503)
      }
      if (Number(item.price) !== serverPrice) {
        return jsonError('A menu price changed while you were ordering. Refresh your cart to see the current total.', 409)
      }

      verifiedItems.push({
        id: row.id,
        name: row.name,
        price: serverPrice,
        qty,
      })
    }

    const itemTotal = verifiedItems.reduce((sum, item) => sum + item.price * item.qty, 0)
    const configuredDeliveryFee = Number(restaurant.delivery_fee)
    const freeDeliveryAbove = Number(restaurant.free_delivery_above)
    if (
      !Number.isSafeInteger(configuredDeliveryFee) || configuredDeliveryFee < 0 ||
      !Number.isSafeInteger(freeDeliveryAbove) || freeDeliveryAbove < 0
    ) {
      console.error('Invalid delivery configuration for restaurant:', restaurantId)
      return jsonError('Restaurant delivery pricing is temporarily unavailable.', 503)
    }
    const deliveryFee = itemTotal >= freeDeliveryAbove ? 0 : configuredDeliveryFee
    const total = itemTotal + deliveryFee

    if (!Number.isSafeInteger(total) || total <= 0) return jsonError('Order total is invalid.', 400)

    let razorpayOrderId: string | null = null
    let razorpayKeyId: string | null = null

    if (paymentMethod === 'UPI') {
      const [keyId, keySecret] = await Promise.all([
        getOptionalVaultSecret('razorpay_key_id'),
        getOptionalVaultSecret('razorpay_key_secret'),
      ])
      razorpayKeyId = keyId || null

      if (!keyId || !keySecret) return jsonError('Online payment is temporarily unavailable. Please try COD or again later.', 503)

      const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64')
      const response = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: total * 100,
          currency: 'INR',
          receipt: idempotencyKey.slice(0, 40),
          notes: { customer_user_id: user.id },
        }),
        cache: 'no-store',
      })

      const razorpayData = await response.json()
      if (!response.ok || !razorpayData.id) {
        return jsonError('Razorpay could not create the payment order. Please retry.', 502)
      }
      razorpayOrderId = razorpayData.id
    }

    const orderCode = `FR-${Date.now()}-${idempotencyKey.slice(-6)}`

    const insertPayload = {
      order_code: orderCode,
      auth_user_id: user.id,
      restaurant_id: restaurantId,
      idempotency_key: idempotencyKey,
      checkout_fingerprint: checkoutFingerprint,
      account_phone: phone,
      customer_name: customerName,
      delivery_address: address.trim(),
      pincode,
      lat: latitude,
      lng: longitude,
      items: verifiedItems,
      item_total: itemTotal,
      delivery_fee: deliveryFee,
      payment_method: paymentMethod,
      payment_status: 'PENDING',
      razorpay_order_id: razorpayOrderId,
      total_amount: total,
      status: paymentMethod === 'COD' ? 'CONFIRMED' : 'PENDING_PAYMENT',
      updated_at: new Date().toISOString(),
    }

    if (paymentMethod === 'UPI') {
      if (existingIntent?.status === 'FAILED') {
        const { data, error } = await db
          .from('chakho_checkout_intents')
          .update({
            checkout_fingerprint: checkoutFingerprint,
            razorpay_order_id: razorpayOrderId,
            total_amount: total,
            order_payload: insertPayload,
            status: 'CREATED',
            razorpay_payment_id: null,
            razorpay_signature: null,
            order_id: null,
            failure_code: null,
            failure_description: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', existingIntent.id)
          .eq('status', 'FAILED')
          .select('id')
          .maybeSingle()

        if (error || !data) {
          console.error('Failed checkout intent retry update:', error?.message || 'Intent state changed')
          return jsonError('Payment retry is already being processed. Please retry checkout.', 409)
        }
      } else {
        const { error: intentError } = await db
          .from('chakho_checkout_intents')
          .insert({
            auth_user_id: user.id,
            idempotency_key: idempotencyKey,
            checkout_fingerprint: checkoutFingerprint,
            razorpay_order_id: razorpayOrderId,
            total_amount: total,
            order_payload: insertPayload,
          })

        if (intentError) {
          console.error('UPI checkout intent save failed:', intentError.message)
          return jsonError('Payment session could not be saved. Please retry safely.', 503)
        }
      }

      return Response.json({
        success: true,
        order: null,
        razorpay: razorpayOrderId && razorpayKeyId
          ? {
              keyId: razorpayKeyId,
              amountPaise: total * 100,
              currency: 'INR',
              razorpayOrderId,
            }
          : null,
        razorpayOrder: razorpayOrderId
          ? { id: razorpayOrderId, amount: total * 100, currency: 'INR' }
          : null,
      })
    }

    const { data: order, error: insertError } = await db
      .from('chakho_orders')
      .insert(insertPayload)
      .select('*')
      .single()

    if (insertError) {
      console.error('FoodRush order insert failed:', insertError.message)

      // Recover safely if another request won the idempotency race.
      const { data: duplicateOrder, error: duplicateLookupError } = await db
        .from('chakho_orders')
        .select('*')
        .eq('auth_user_id', user.id)
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle()

      if (duplicateLookupError) {
        console.error('Duplicate order recovery failed:', duplicateLookupError.message)
        return jsonError('We could not confirm your order. Please check order history.', 500)
      }

      if (duplicateOrder) {
        if (duplicateOrder.checkout_fingerprint && duplicateOrder.checkout_fingerprint !== checkoutFingerprint) {
          return jsonError('This checkout reference belongs to a different cart or delivery request. Refresh your cart and retry.', 409)
        }
        if (duplicateOrder.payment_status === 'PAID') {
          return Response.json({ success: true, duplicate: true, alreadyPaid: true, order: customerOrderSummary(duplicateOrder), razorpay: null, razorpayOrder: null })
        }
        if (duplicateOrder.payment_method === 'UPI') {
          await ensureInitialPaymentAttempt(db, duplicateOrder)
        }

        const duplicateKeyId = duplicateOrder.razorpay_order_id
          ? await getOptionalVaultSecret('razorpay_key_id')
          : null

        return Response.json({
          success: true,
          duplicate: true,
          order: customerOrderSummary(duplicateOrder),
          razorpay: duplicateOrder.razorpay_order_id && duplicateKeyId
            ? {
                keyId: duplicateKeyId,
                amountPaise: Number(duplicateOrder.total_amount) * 100,
                currency: 'INR',
                razorpayOrderId: duplicateOrder.razorpay_order_id,
              }
            : null,
          razorpayOrder: duplicateOrder.razorpay_order_id
            ? {
                id: duplicateOrder.razorpay_order_id,
                amount: Number(duplicateOrder.total_amount) * 100,
                currency: 'INR',
              }
            : null,
        })
      }

      return jsonError('We could not save your order. Please retry.', 500)
    }

    if (order.payment_method === 'UPI') {
      await ensureInitialPaymentAttempt(db, order)
    }

    const { error: eventError } = await db.from('chakho_order_events').insert({
      order_id: order.id,
      actor_user_id: user.id,
      event_type: 'ORDER_CREATED',
      event_data: { payment_method: paymentMethod, total_amount: total },
    })

    if (eventError) {
      console.error('ORDER_CREATED event insert failed:', eventError.message)
    }

    return Response.json({
      success: true,
      order: customerOrderSummary(order),
      razorpay: razorpayOrderId && razorpayKeyId
        ? {
            keyId: razorpayKeyId,
            amountPaise: total * 100,
            currency: 'INR',
            razorpayOrderId,
          }
        : null,
      razorpayOrder: razorpayOrderId
        ? { id: razorpayOrderId, amount: total * 100, currency: 'INR' }
        : null,
    })
  } catch (error) {
    console.error('FoodRush order create error:', error)
    return jsonError('Order service is temporarily unavailable.', 500)
  }
}
