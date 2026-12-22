import { NextResponse, type NextRequest } from 'next/server'
import { getBrandName, getMode, getPortalUrl, getSlug } from '@/lib/config'
import { t, type Key } from '@/lib/i18n'
import { verifyIdentity } from '@/lib/identity'

/**
 * Under the portal, refuse every request that does not carry a valid identity token, whether or not a page remembers to
 * call getUser(). Anyone can reach this app's own address directly, so the token is the only proof. Only /api/health
 * is open (it reports a misconfigured build itself). API paths are answered in JSON, pages with a small HTML page.
 * Standalone mode does nothing. (`req.nextUrl.pathname` does not include the base path.)
 */
export async function proxy(req: NextRequest) {
  const mode = getMode()
  if (mode === 'standalone') return NextResponse.next()

  const { pathname } = req.nextUrl
  if (pathname === '/api/health' || pathname === '/api/health/') return NextResponse.next()

  const headers = { 'cache-control': 'no-store' }
  const isApi = pathname === '/api' || pathname.startsWith('/api/')

  // A portal build started without a usable PORTAL_URL: refuse everything rather than run open. A person gets a short
  // page that says the app is not set up yet, and nothing about how it is configured.
  if (mode === 'misconfigured') {
    if (!isApi) return htmlPage(noticePage('notConfigured'), 503)
    const message = 'Misconfigured: PORTAL_URL is required for a portal build.'
    return NextResponse.json({ error: { code: 'misconfigured', message } }, { status: 503, headers })
  }

  if (await verifyIdentity(req.headers.get('x-365-identity'))) return NextResponse.next()

  if (isApi) return NextResponse.json({ error: { code: 'unauthenticated' } }, { status: 401, headers })
  return htmlPage(noticePage('openFrom', `${getPortalUrl()}/${getSlug()}`), 401)
}

const htmlPage = (html: string, status: number) =>
  new NextResponse(html, { status, headers: { 'cache-control': 'no-store', 'content-type': 'text/html; charset=utf-8' } })

// Everything except Next's static assets and the favicon. (The image optimiser is off, see next.config.ts, so
// /_next/image serves nothing and stays behind the gate.) The home page needs its own entry: under a base path,
// `/<slug>` has no trailing slash and the catch-all alone does not match it.
export const config = { matcher: ['/', '/((?!_next/static/|favicon\\.ico$).+)'] }

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** A self-contained page (no script, no stylesheet) with a heading in both languages and, if given, a link to `href`. */
function noticePage(heading: 'openFrom' | 'notConfigured', href?: string): string {
  const brandName = getBrandName()
  const text = (locale: 'zh-HK' | 'en', key: Key) => escapeHtml(t(locale, key, { brand: brandName }))
  const link = (locale: 'zh-HK' | 'en') =>
    href ? `\n<p style="margin:0 0 .5rem" lang="${locale}"><a href="${escapeHtml(href)}" style="color:#174f7f">${text(locale, 'openLink')}</a></p>` : ''
  return `<!doctype html>
<html lang="zh-HK">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(brandName)}</title>
</head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;background:#f6f8fa;color:#1f2933">
<main style="max-width:28rem;padding:2rem;text-align:center">
<h1 style="font-size:1.25rem;margin:0 0 .5rem" lang="zh-HK">${text('zh-HK', heading)}</h1>
<h1 style="font-size:1.25rem;margin:0 0 1.5rem" lang="en">${text('en', heading)}</h1>${link('zh-HK')}${link('en')}
</main>
</body>
</html>`
}
