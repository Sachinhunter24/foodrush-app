import { NextRequest } from 'next/server'
import { adminDb, authenticatedUser, hasRole, jsonError } from '@/lib/server/foodrush'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function POST(request: NextRequest) {
  try {
    const user = await authenticatedUser(request)
    if (!user) return jsonError('Please sign in before updating an order.', 401)

    const body = await request.json()
    const orderId = String(body.orderId || '').trim()
    const nextStatus = String(body.status || '').toUpperCase()
    const cashReceived = body.cashReceived === true

    if (!UUID.test(orderId)) return jsonError('Invalid order reference.', 400)

    const kitchenStep = nextStatus === 'PREPARING' || nextStatus === 'READY_FOR_PICKUP'
    const deliveryStep = nextStatus === 'OUT_FOR_DELIVERY' || nextStatus === 'DELIVERED'
    if (!kitchenStep && !deliveryStep) return jsonError('Invalid order status transition.', 400)

    const permitted = kitchenStep
      ? await hasRole(user.id, ['owner', 'admin', 'kitchen'])
      : await hasRole(user.id, ['owner', 'admin', 'rider'])
    if (!permitted) return jsonError('You are not authorized to update this order.', 403)

    const db = adminDb()
    const { data: order, error: readError } = await db
      .from('chakho_orders')
      .select('id,status,payment_method,payment_status')
      .eq('id', orderId)
      .maybeSingle()

    if (readError || !order) return jsonError('Order not found.', 404)

    const allowedPrevious: Record<string, string> = {
      PREPARING: 'CONFIRMED',
      READY_FOR_PICKUP: 'PREPARING',
      OUT_FOR_DELIVERY: 'READY_FOR_PICKUP',
      DELIVERED: 'OUT_FOR_DELIVERY',
    }
    if (order.status !== allowedPrevious[nextStatus]) {
      return jsonError(`Order must be ${allowedPrevious[nextStatus].replaceAll('_', ' ')} before this action.`, 409)
    }

    if (nextStatus === 'DELIVERED') {
      if (order.payment_method === 'UPI' && order.payment_status !== 'PAID') {
        return jsonError('Online payment must be verified before delivery.', 409)
      }
      if (order.payment_method === 'COD' && !cashReceived) {
        return jsonError('Confirm that COD cash was physically collected.', 409)
      }
    }

    const now = new Date().toISOString()
    const update: Record<string, unknown> = {
      status: nextStatus,
      updated_at: now,
    }
    if (nextStatus === 'DELIVERED') {
      update.delivered_at = now
      if (order.payment_method === 'COD') {
        update.payment_status = 'PAID'
        update.cash_collected_at = now
      }
    }

    const { data: updated, error: updateError } = await db
      .from('chakho_orders')
      .update(update)
      .eq('id', orderId)
      .eq('status', order.status)
      .select('*')
      .maybeSingle()

    if (updateError) return jsonError('Could not update order status.', 500)
    if (!updated) return jsonError('Order was updated by another operator. Refresh and try again.', 409)

    const eventType = `ORDER_${nextStatus}`
    const { error: eventError } = await db.from('chakho_order_events').insert({
      order_id: orderId,
      actor_user_id: user.id,
      event_type: eventType,
      event_data: {
        from: order.status,
        to: nextStatus,
        cash_received: nextStatus === 'DELIVERED' && order.payment_method === 'COD' ? cashReceived : false,
      },
    })
    if (eventError) console.error('Order event insert failed:', eventError.message)

    const { error: auditError } = await db.from('chakho_order_audits').insert({
      order_id: orderId,
      actor_role: kitchenStep ? 'kitchen_operator' : 'delivery_operator',
      action: eventType,
      old_status: order.status,
      new_status: nextStatus,
      old_payment_status: order.payment_status,
      new_payment_status: nextStatus === 'DELIVERED' && order.payment_method === 'COD' ? 'PAID' : order.payment_status,
      meta: { actor_user_id: user.id },
    })
    if (auditError) console.error('Order audit insert failed:', auditError.message)

    return Response.json({ success: true, order: updated })
  } catch (error) {
    console.error('Order transition error:', error)
    return jsonError('Order update service is temporarily unavailable.', 500)
  }
}
