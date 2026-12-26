export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  return Response.json({ success: false, error: 'This legacy checkout endpoint is disabled. Use the authenticated Chakho checkout.' }, { status: 410 })
}
export async function POST() {
  return Response.json({ success: false, error: 'This legacy checkout endpoint is disabled. Use the authenticated Chakho checkout.' }, { status: 410 })
}
export async function PATCH() {
  return Response.json({ success: false, error: 'This legacy checkout endpoint is disabled. Use the authenticated Chakho checkout.' }, { status: 410 })
}
