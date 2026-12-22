import { getMode, getSlug } from '@/lib/config'

export const dynamic = 'force-dynamic'

/**
 * Open in both modes, no identity needed: the portal and hosting checks use it. It says "ok" only when the app can
 * serve: a portal build started without PORTAL_URL refuses every other request, so its health check fails too.
 */
export function GET() {
  if (getMode() === 'misconfigured') {
    return Response.json({ ok: false, error: 'misconfigured' }, { status: 503, headers: { 'cache-control': 'no-store' } })
  }
  return Response.json({ ok: true, slug: getSlug() })
}
