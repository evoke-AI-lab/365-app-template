import { afterEach, describe, expect, it, vi } from 'vitest'
import { GET } from '@/app/api/health/route'
import { getSlug } from '@/lib/config'

afterEach(() => vi.unstubAllEnvs())

describe('GET /api/health', () => {
  it('answers 200 { ok: true, slug } standalone and in portal mode', async () => {
    for (const portalUrl of ['', 'http://localhost:3650']) {
      vi.stubEnv('PORTAL_URL', portalUrl)
      vi.stubEnv('NEXT_PUBLIC_BASE_PATH', portalUrl ? `/${getSlug()}` : '')
      const res = GET()
      expect(res.status, portalUrl).toBe(200)
      expect(await res.json()).toEqual({ ok: true, slug: getSlug() })
    }
  })

  it('answers 503 { ok: false, error: "misconfigured" } for a portal build started without PORTAL_URL', async () => {
    vi.stubEnv('NEXT_PUBLIC_BASE_PATH', `/${getSlug()}`)
    vi.stubEnv('PORTAL_URL', '')
    const res = GET()
    expect(res.status).toBe(503)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.json()).toEqual({ ok: false, error: 'misconfigured' })
  })
})
