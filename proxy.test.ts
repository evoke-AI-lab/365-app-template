import { AsyncLocalStorage } from 'node:async_hooks'
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type JWTVerifyGetKey } from 'jose'
import { NextRequest } from 'next/server'
import { unstable_doesMiddlewareMatch as doesMatch } from 'next/experimental/testing/server'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// The proxy verifies through the real verifyIdentity; only the key source is swapped for a local one (no network).
const keys = vi.hoisted(() => ({ current: undefined as unknown }))
vi.mock('jose', async (importOriginal) => ({
  ...(await importOriginal<typeof import('jose')>()),
  createRemoteJWKSet: () => keys.current as JWTVerifyGetKey,
}))

import { config, proxy } from '@/proxy'
import { getSlug } from '@/lib/config'
import { t } from '@/lib/i18n'

const PORTAL = 'http://localhost:3650'
const SLUG = getSlug() // from 365.json
let privateKey: CryptoKey

beforeAll(async () => {
  globalThis.AsyncLocalStorage = AsyncLocalStorage // the matcher helper expects Next's runtime global
  const pair = await generateKeyPair('ES256')
  privateKey = pair.privateKey
  keys.current = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: 'k', alg: 'ES256' }] })
})

beforeEach(() => {
  vi.stubEnv('PORTAL_URL', PORTAL)
  vi.stubEnv('BRAND_NAME', '') // the default name, whatever the shell running the tests has set
  vi.spyOn(console, 'warn').mockImplementation(() => {}) // why a token was refused (lib/identity.test.ts checks it)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

function token(aud = SLUG) {
  return new SignJWT({ name: 'Chan Tai Man', user_type: 'school', schools: [], locale: 'en' })
    .setProtectedHeader({ alg: 'ES256', kid: 'k' })
    .setIssuer(PORTAL).setAudience(aud).setSubject('u1').setIssuedAt().setExpirationTime('5m')
    .sign(privateKey)
}

// The proxy sees paths without the base path, so these URLs are what it receives for /<slug>/<path>.
const req = (path: string, t?: string) =>
  new NextRequest(`http://localhost:3651${path}`, { headers: t ? { 'x-365-identity': t } : {} })
const passes = (res: Response) => res.headers.get('x-middleware-next') === '1' && res.status === 200

describe('proxy matcher (under the /<slug> base path)', () => {
  const matches = (path: string) => doesMatch({ config, nextConfig: { basePath: `/${SLUG}` }, url: `/${SLUG}${path}` })

  it('covers the home page, nested pages and API paths', () => {
    for (const p of ['', '/', '/x', '/x/y', '/api/health', '/api/secret', '/x?_rsc=1', '/faviconXico', '/faviconXico-reports', '/favicon.ico.bak', '/favicon.ico.html', '/_next/staticfoo', '/_next/imagefoo', '/_next/image/x', '/_next/image']) {
      expect(matches(p), p).toBe(true)
    }
  })

  it('skips only Next static assets and the favicon (the image optimiser is off, so /_next/image is gated too)', () => {
    for (const p of ['/_next/static/chunks/a.js', '/favicon.ico']) expect(matches(p), p).toBe(false)
  })
})

describe('proxy in portal mode', () => {
  it('answers 401 HTML for a page with no token', async () => {
    const res = await proxy(req('/'))
    expect(res.status).toBe(401)
    expect(res.headers.get('content-type')).toContain('text/html')
    expect(res.headers.get('cache-control')).toBe('no-store')
    const html = await res.text()
    // The same text lib/i18n.ts holds (every string on screen lives there).
    expect(html).toContain(t('zh-HK', 'openFrom', { brand: '365' }))
    expect(html).toContain(t('en', 'openFrom', { brand: '365' }))
    expect(html).toContain('請由 365 進入')
    expect(html).toContain('Please open this app from 365')
    expect(html).toContain(`href="http://localhost:3650/${SLUG}"`)
    // The link says where it goes, in both languages, rather than showing the bare address.
    expect(html).toMatch(new RegExp(`<a href="http://localhost:3650/${SLUG}"[^>]*>前往 365 打開這個 App</a>`))
    expect(html).toMatch(new RegExp(`<a href="http://localhost:3650/${SLUG}"[^>]*>Open this app from 365</a>`))
    expect(html).not.toContain(`>http://localhost:3650/${SLUG}<`)
    expect(html).not.toContain('<script')
  })

  it('answers 401 JSON for an API path with no token', async () => {
    const res = await proxy(req('/api/things'))
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: { code: 'unauthenticated' } })
  })

  it('lets a valid token through', async () => {
    expect(passes(await proxy(req('/', await token())))).toBe(true)
    expect(passes(await proxy(req('/api/things', await token())))).toBe(true)
  })

  it('refuses a token for another audience, a garbage token and a token under a different issuer URL', async () => {
    expect((await proxy(req('/', await token(`${SLUG}-other`)))).status).toBe(401)
    expect((await proxy(req('/', 'garbage'))).status).toBe(401)
    vi.stubEnv('PORTAL_URL', 'http://localhost:9999')
    expect((await proxy(req('/', await token()))).status).toBe(401)
  })

  it('exempts /api/health and nothing near it', async () => {
    expect(passes(await proxy(req('/api/health')))).toBe(true)
    expect((await proxy(req('/api/health/extra'))).status).toBe(401)
    expect((await proxy(req('/api/healthz'))).status).toBe(401)
    expect((await proxy(req('/API/health'))).status).toBe(401)
  })

  it('escapes the brand name in the 401 page', async () => {
    vi.stubEnv('BRAND_NAME', '<b>&"')
    const html = await (await proxy(req('/'))).text()
    expect(html).not.toContain('<b>')
    expect(html).toContain('&#60;b&#62;&#38;&#34;')
  })
})

describe('proxy in standalone mode', () => {
  it('passes everything, with or without a token', async () => {
    vi.stubEnv('PORTAL_URL', '')
    expect(passes(await proxy(req('/')))).toBe(true)
    expect(passes(await proxy(req('/api/things')))).toBe(true)
    expect(passes(await proxy(req('/', 'garbage')))).toBe(true)
  })
})

describe('proxy when misconfigured (portal build, no PORTAL_URL)', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_BASE_PATH', `/${SLUG}`)
    vi.stubEnv('PORTAL_URL', '')
  })

  it('refuses API paths, even with a token, with the misconfigured JSON', async () => {
    for (const p of ['/api/things', '/api']) {
      const res = await proxy(req(p, await token()))
      expect(res.status, p).toBe(503)
      expect((await res.json()).error.code).toBe('misconfigured')
    }
  })

  it('answers a page with a small bilingual "not set up yet" page that gives no configuration details', async () => {
    for (const p of ['/', '/x']) {
      const res = await proxy(req(p, await token()))
      expect(res.status, p).toBe(503)
      expect(res.headers.get('content-type')).toContain('text/html')
      expect(res.headers.get('cache-control')).toBe('no-store')
      const html = await res.text()
      expect(html).toContain(t('zh-HK', 'notConfigured'))
      expect(html).toContain(t('en', 'notConfigured'))
      expect(html).not.toMatch(/PORTAL_URL|misconfigured|<script|<a /i)
    }
  })

  it('still lets /api/health answer', async () => {
    expect(passes(await proxy(req('/api/health')))).toBe(true)
  })
})
