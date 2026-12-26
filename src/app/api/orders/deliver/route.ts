import { NextRequest } from 'next/server'
import { adminDb, authenticatedUser, hasRole, jsonError } from '@/lib/server/foodrush'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  try {
    const user = await authenticatedUser(request)
    if (!user) return jsonError('Please sign in before updating an order.', 401)

    const permitted = await hasRole(user.id, ['owner', 'admin', 'rider'])
    if (!permitted) return jsonError('You are not authorized to deliver orders.', 403)

    const body = await request.json()
    const orderId = String(body.orderId ?? '').trim()
    const cashReceived = body.cashReceived === true
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderId)) {
      return jsonError('Invalid order reference.', 400)
    }

    const db = adminDb()
    const { data: order, error: readError } = await db
      .from('chakho_orders')
      .select('id,status,payment_method,payment_status')
      .eq('id', orderId)
      .maybeSingle()

    if (readError || !order) return jsonError('Order not found.', 404)
    if (order.status === 'DELIVERED') {
      return Response.json({ success: true, alreadyDelivered: true })
    }
    if (order.status !== 'OUT_FOR_DELIVERY') {
      return jsonError('Only an order marked OUT FOR DELIVERY can be completed.', 409)
    }
    if (order.payment_method === 'UPI' && order.payment_status !== 'PAID') {
      return jsonError('Online payment must be verified before delivery.', 409)
    }
    if (order.payment_method === 'COD' && !cashReceived) {
      return jsonError('Confirm that the COD cash was physically collected before marking delivered.', 409)
    }

    const now = new Date().toISOString()
    const update: Record<string, unknown> = {
      status: 'DELIVERED',
      delivered_at: now,
      updated_at: now,
    }
    if (order.payment_method === 'COD') {
      update.payment_status = 'PAID'
      update.cash_collected_at = now
    }

    const { data: updated, error: updateError } = await db
      .from('chakho_orders')
      .update(update)
      .eq('id', orderId)
      .eq('status', 'OUT_FOR_DELIVERY')
      .select('*')
      .maybeSingle()

    if (updateError) return jsonError('Could not update delivery status.', 500)
    if (!updated) return jsonError('Order was updated by another operator. Refresh and try again.', 409)

    const { error: eventError } = await db.from('chakho_order_events').insert({
      order_id: orderId,
      actor_user_id: user.id,
      event_type: 'ORDER_DELIVERED',
      event_data: {
        payment_method: order.payment_method,
        cash_received: order.payment_method === 'COD' ? cashReceived : false,
      },
    })
    if (eventError) console.error('Delivery event insert failed:', eventError.message)

    const { error: auditError } = await db.from('chakho_order_audits').insert({
      order_id: orderId,
      actor_role: 'delivery_operator',
      action: 'ORDER_DELIVERED',
      old_status: 'OUT_FOR_DELIVERY',
      new_status: 'DELIVERED',
      old_payment_status: order.payment_status,
      new_payment_status: order.payment_method === 'COD' ? 'PAID' : order.payment_status,
      meta: { actor_user_id: user.id, cash_received: order.payment_method === 'COD' ? cashReceived : false },
    })
    if (auditError) console.error('Delivery audit insert failed:', auditError.message)

    return Response.json({ success: true, order: updated })
  } catch (error) {
    console.error('FoodRush delivery update error:', error)
    return jsonError('Delivery service is temporarily unavailable.', 500)
  }
}
