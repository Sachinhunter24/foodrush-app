import { NextRequest } from 'next/server'
import { adminDb, authenticatedUser, hasRole, jsonError } from '@/lib/server/foodrush'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const user = await authenticatedUser(request)
    if (!user) return jsonError('Please sign in to view orders.', 401)

    const scope = request.nextUrl.searchParams.get('scope') ?? 'customer'
    const db = adminDb()

    if (scope === 'customer') {
      const { data, error } = await db
        .from('chakho_orders')
        .select('id,order_code,status,payment_status,payment_method,total_amount,item_total,delivery_fee,items,delivery_address,pincode,created_at,updated_at,delivered_at')
        .eq('auth_user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(100)

      if (error) return jsonError('Could not load your order history.', 500)
      return Response.json({ success: true, orders: data ?? [] }, {
        headers: { 'Cache-Control': 'no-store' },
      })
    }

    if (scope === 'operations') {
      const permitted = await hasRole(user.id, ['owner', 'admin', 'kitchen'])
      if (!permitted) return jsonError('You are not authorized to view kitchen orders.', 403)

      // Kitchen users only need operational fields. Owner/admin can see the full ledger.
      const isManager = await hasRole(user.id, ['owner', 'admin'])
      let query = db
        .from('chakho_orders')
        .select(isManager
          ? '*'
          : 'id,order_code,customer_name,account_phone,delivery_address,pincode,items,total_amount,payment_method,payment_status,status,created_at,updated_at')
        .order('created_at', { ascending: false })
        .limit(200)

      if (!isManager) query = query.in('status', ['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY'])

      const { data, error } = await query
      if (error) return jsonError('Could not load operations orders.', 500)
      return Response.json({ success: true, orders: data ?? [] }, {
        headers: { 'Cache-Control': 'no-store' },
      })
    }

    if (scope === 'rider') {
      const permitted = await hasRole(user.id, ['owner', 'admin', 'rider'])
      if (!permitted) return jsonError('You are not authorized to view delivery orders.', 403)

      const { data, error } = await db
        .from('chakho_orders')
        .select('id,order_code,customer_name,account_phone,delivery_address,pincode,total_amount,payment_method,payment_status,status,created_at,updated_at')
        .in('status', ['READY_FOR_PICKUP', 'OUT_FOR_DELIVERY'])
        .order('created_at', { ascending: true })
        .limit(100)

      if (error) return jsonError('Could not load delivery orders.', 500)
      const eligible = (data ?? []).filter((order) =>
        order.payment_method === 'COD' || order.payment_status === 'PAID',
      )
      return Response.json({ success: true, orders: eligible }, {
        headers: { 'Cache-Control': 'no-store' },
      })
    }

    return jsonError('Invalid order view.', 400)
  } catch (error) {
    console.error('FoodRush order list error:', error)
    return jsonError('Order service is temporarily unavailable.', 500)
  }
}
