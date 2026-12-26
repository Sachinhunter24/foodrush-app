import { NextRequest } from 'next/server'
import {
  adminDb,
  authenticatedUser,
  jsonError,
} from '@/lib/server/foodrush'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = {
  params: Promise<{ id: string }>
}

export async function GET(
  request: NextRequest,
  context: RouteContext,
) {
  try {
    const user = await authenticatedUser(request)

    if (!user) {
      return jsonError('Please sign in to view this order.', 401)
    }

    const { id } = await context.params

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
    ) {
      return jsonError('Order not found.', 404)
    }

    const db = adminDb()

    const { data: order, error: orderError } = await db
      .from('chakho_orders')
      .select(
        'id,order_code,status,payment_status,payment_method,total_amount,item_total,delivery_fee,items,delivery_address,pincode,created_at,updated_at,delivered_at',
      )
      .eq('id', id)
      .eq('auth_user_id', user.id)
      .maybeSingle()

    if (orderError) {
      console.error('Customer order detail load error:', orderError.message)
      return jsonError('Could not load this order.', 500)
    }

    if (!order) {
      return jsonError('Order not found.', 404)
    }

    const [eventsResult, attemptsResult] = await Promise.all([
      db
        .from('chakho_order_events')
        .select('event_type,event_data,created_at')
        .eq('order_id', order.id)
        .order('created_at', { ascending: true }),

      db
        .from('chakho_payment_attempts')
        .select(
          'attempt_number,payment_method,amount,currency,status,created_at,authorized_at,captured_at,failed_at',
        )
        .eq('order_id', order.id)
        .eq('auth_user_id', user.id)
        .order('attempt_number', { ascending: true }),
    ])

    if (eventsResult.error || attemptsResult.error) {
      console.error(
        'Customer order detail related data error:',
        eventsResult.error?.message,
        attemptsResult.error?.message,
      )
      return jsonError('Could not load order details.', 500)
    }

    const timeline = (eventsResult.data ?? []).map((event) => {
      const data =
        event.event_data &&
        typeof event.event_data === 'object' &&
        !Array.isArray(event.event_data)
          ? event.event_data as Record<string, unknown>
          : {}

      return {
        event_type: event.event_type,
        created_at: event.created_at,
        from: typeof data.from === 'string' ? data.from : null,
        to: typeof data.to === 'string' ? data.to : null,
      }
    })

    return Response.json(
      {
        success: true,
        order,
        payment_attempts: attemptsResult.data ?? [],
        timeline,
      },
      {
        headers: { 'Cache-Control': 'no-store' },
      },
    )
  } catch (error) {
    console.error('Customer order detail API error:', error)
    return jsonError('Order service is temporarily unavailable.', 500)
  }
}
