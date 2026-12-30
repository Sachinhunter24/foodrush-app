import { NextRequest } from 'next/server'
import { adminDb } from '@/lib/server/foodrush'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(_request: NextRequest) {
  try {
    const db = adminDb()

    const { data: restaurants, error: restaurantError } = await db
      .from('restaurants')
      .select('id,name,slug,delivery_fee,free_delivery_above')
      .eq('is_active', true)
      .order('created_at', { ascending: true })
      .limit(2)

    if (restaurantError) {
      console.error('Restaurant load error:', restaurantError.message)
      return Response.json(
        { success: false, error: 'Restaurant is temporarily unavailable.' },
        { status: 503 },
      )
    }

    if (!restaurants?.length || restaurants.length !== 1) {
      return Response.json(
        { success: false, error: 'Restaurant selection is unavailable.' },
        { status: 503 },
      )
    }

    const restaurant = restaurants[0]

    const { data: items, error } = await db
      .from('menu_items')
      .select('item_id:id,name,price,available:is_available')
      .eq('restaurant_id', restaurant.id)
      .eq('is_available', true)
      .order('sort_order', { ascending: true })

    if (error) {
      console.error('Menu load error:', error.message)
      return Response.json(
        { success: false, error: 'Menu is temporarily unavailable.' },
        { status: 503 },
      )
    }

    return Response.json(
      { success: true, restaurant, items: items ?? [] },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('Menu API error:', error)
    return Response.json(
      { success: false, error: 'Menu service is temporarily unavailable.' },
      { status: 503 },
    )
  }
}
