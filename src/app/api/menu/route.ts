import { NextRequest } from 'next/server'
import { adminDb } from '@/lib/server/foodrush'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(_request: NextRequest) {
  try {
    const db = adminDb()
    const { data, error } = await db
      .from('menu_items')
      .select('item_id:id,name,price,available:is_available')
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
      { success: true, items: data ?? [] },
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
