import { SignJWT, UnsecuredJWT, createLocalJWKSet, errors, exportJWK, generateKeyPair, type JWK, type JWTVerifyGetKey } from 'jose'
import { beforeAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getSlug } from '@/lib/config'
import { verifyIdentity } from '@/lib/identity'

const PORTAL = 'http://localhost:3650'
const SLUG = getSlug() // from 365.json, so changing the slug there keeps these tests green
const KID = 'test-key'

let key: CryptoKey
let otherKey: CryptoKey
let jwks: JWTVerifyGetKey

beforeAll(async () => {
  const pair = await generateKeyPair('ES256')
  key = pair.privateKey
  const publicJwk: JWK = { ...(await exportJWK(pair.publicKey)), kid: KID, alg: 'ES256', use: 'sig' }
  jwks = createLocalJWKSet({ keys: [publicJwk] })
  otherKey = (await generateKeyPair('ES256')).privateKey
})

beforeEach(() => vi.stubEnv('PORTAL_URL', PORTAL))
afterEach(() => vi.unstubAllEnvs())

type Over = { iss?: string; aud?: string; exp?: number; extra?: Record<string, unknown>; signWith?: CryptoKey }
function sign(over: Over = {}, claims: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000)
  return new SignJWT({
    name: 'Chan Tai Man',
    user_type: 'school',
    schools: [{ id: 's1', name: 'Example School', role: 'TEACHER' }],
    locale: 'en',
    ...claims,
    ...over.extra,
  })
    .setProtectedHeader({ alg: 'ES256', kid: KID })
    .setIssuer(over.iss ?? PORTAL)
    .setAudience(over.aud ?? SLUG)
    .setSubject('user-1')
    .setIssuedAt(now)
    .setExpirationTime(over.exp ?? now + 300)
    .sign(over.signWith ?? key)
}

describe('verifyIdentity', () => {
  it('accepts a valid token and returns the user with the token attached', async () => {
    const token = await sign()
    expect(await verifyIdentity(token, { jwks })).toEqual({
      id: 'user-1',
      name: 'Chan Tai Man',
      userType: 'school',
      schools: [{ id: 's1', name: 'Example School', role: 'TEACHER' }],
      locale: 'en',
      token,
    })
  })

  it('rejects wrong audience, wrong issuer, expired, HS256, alg none, garbage and null', async () => {
    const now = Math.floor(Date.now() / 1000)
    const hs256 = await new SignJWT({ name: 'x', user_type: 'school', schools: [], locale: 'en' })
      .setProtectedHeader({ alg: 'HS256', kid: KID })
      .setIssuer(PORTAL).setAudience(SLUG).setSubject('user-1').setIssuedAt(now).setExpirationTime(now + 300)
      .sign(new TextEncoder().encode('a-test-secret-that-is-long-enough-for-hs256'))
    const none = new UnsecuredJWT({ name: 'x', user_type: 'school', schools: [], locale: 'en' })
      .setIssuer(PORTAL).setAudience(SLUG).setSubject('user-1').setIssuedAt(now).setExpirationTime(now + 300)
      .encode()

    expect(await verifyIdentity(await sign({ aud: `${SLUG}-other` }), { jwks })).toBeNull()
    expect(await verifyIdentity(await sign({ iss: 'http://localhost:9999' }), { jwks })).toBeNull()
    expect(await verifyIdentity(await sign({ exp: now - 60 }), { jwks })).toBeNull()
    expect(await verifyIdentity(hs256, { jwks })).toBeNull()
    expect(await verifyIdentity(none, { jwks })).toBeNull()
    expect(await verifyIdentity('not-a-token', { jwks })).toBeNull()
    expect(await verifyIdentity('', { jwks })).toBeNull()
    expect(await verifyIdentity(null, { jwks })).toBeNull()
  })

  it('rejects a token signed by a different key', async () => {
    expect(await verifyIdentity(await sign({ signWith: otherKey }), { jwks })).toBeNull()
  })

  it('drops unexpected claims and never returns an email', async () => {
    const user = await verifyIdentity(await sign({ extra: { email: 'teacher@example.com', is_admin: true } }), { jwks })
    expect(user).not.toBeNull()
    expect(Object.keys(user!).sort()).toEqual(['id', 'locale', 'name', 'schools', 'token', 'userType'])
    expect(JSON.stringify(user)).not.toContain('teacher@example.com')
  })

  it('falls back to zh-HK when locale is not one of the two allowed values', async () => {
    expect((await verifyIdentity(await sign({}, { locale: 'fr' }), { jwks }))?.locale).toBe('zh-HK')
    expect((await verifyIdentity(await sign({}, { locale: undefined }), { jwks }))?.locale).toBe('zh-HK')
    expect((await verifyIdentity(await sign({}, { locale: 'zh-HK' }), { jwks }))?.locale).toBe('zh-HK')
  })

  it('drops school entries with an unknown role or the wrong shape', async () => {
    const schools = [
      { id: 's1', name: 'One', role: 'ADMIN' },
      { id: 's2', name: 'Two', role: 'PRINCIPAL' },
      { id: 's3', name: 'Three' },
      'nonsense',
      null,
      { id: 's4', name: 'Four', role: 'STUDENT', extra: 1 },
    ]
    const user = await verifyIdentity(await sign({}, { schools }), { jwks })
    expect(user?.schools).toEqual([
      { id: 's1', name: 'One', role: 'ADMIN' },
      { id: 's4', name: 'Four', role: 'STUDENT' },
    ])
  })

  it('rejects a token with an unknown user_type', async () => {
    expect(await verifyIdentity(await sign({}, { user_type: 'admin' }), { jwks })).toBeNull()
  })

  it('answers null, not an error, when the keys cannot be fetched', async () => {
    const unreachable: JWTVerifyGetKey = async () => { throw new Error('portal unreachable') }
    expect(await verifyIdentity(await sign(), { jwks: unreachable })).toBeNull()
  })

  it('returns null when there is no portal to check against', async () => {
    vi.stubEnv('PORTAL_URL', '')
    expect(await verifyIdentity(await sign(), { jwks })).toBeNull()
  })

  it('without injected keys, fetches them from the portal and answers null when it is unreachable', async () => {
    vi.stubEnv('PORTAL_URL', 'http://127.0.0.1:1') // nothing listens here
    expect(await verifyIdentity(await sign({ iss: 'http://127.0.0.1:1' }))).toBeNull()
  })

  it('refuses a token older than 5 minutes, or issued in the future, even when its exp is still ahead', async () => {
    const now = Math.floor(Date.now() / 1000)
    const at = (iat: number, exp: number) =>
      new SignJWT({ name: 'Chan Tai Man', user_type: 'school', schools: [], locale: 'en' })
        .setProtectedHeader({ alg: 'ES256', kid: KID }).setIssuer(PORTAL).setAudience(SLUG).setSubject('user-1')
        .setIssuedAt(iat).setExpirationTime(exp).sign(key)
    expect(await verifyIdentity(await at(now - 400, now + 100), { jwks })).toBeNull()
    expect(await verifyIdentity(await at(now + 120, now + 420), { jwks })).toBeNull()
    // A clock a few seconds apart from the portal's is tolerated.
    expect(await verifyIdentity(await at(now + 5, now + 305), { jwks })).not.toBeNull()
  })

  it('accepts a token for 5 minutes plus up to 30 seconds of clock difference, and not a second more', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2030-01-01T00:00:00Z'))
      const now = Math.floor(Date.now() / 1000)
      const at = (iat: number, exp: number) =>
        new SignJWT({ name: 'Chan Tai Man', user_type: 'school', schools: [], locale: 'en' })
          .setProtectedHeader({ alg: 'ES256', kid: KID }).setIssuer(PORTAL).setAudience(SLUG).setSubject('user-1')
          .setIssuedAt(iat).setExpirationTime(exp).sign(key)
      const ok = async (iat: number, exp: number) => (await verifyIdentity(await at(iat, exp), { jwks })) !== null
      expect(await ok(now - 300, now - 29)).toBe(true) // 29 s past exp
      expect(await ok(now - 300, now - 30)).toBe(false)
      expect(await ok(now - 330, now + 10)).toBe(true) // 330 s after it was issued
      expect(await ok(now - 331, now + 10)).toBe(false)
      expect(await ok(now + 30, now + 330)).toBe(true) // the portal's clock 30 s ahead
      expect(await ok(now + 31, now + 331)).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('verifyIdentity logs why it refused a token it could check, never the token', () => {
  let warn: ReturnType<typeof vi.spyOn>
  beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => {}) })
  afterEach(() => warn.mockRestore())
  const logged = () => warn.mock.calls.map((c: unknown[]) => c.join(' '))

  it('a correctly signed token for another app, from another issuer, or expired: says which', async () => {
    const now = Math.floor(Date.now() / 1000)
    const tokens = [await sign({ aud: `${SLUG}-other` }), await sign({ iss: 'http://localhost:9999' }), await sign({ exp: now - 60 })]
    for (const t of tokens) expect(await verifyIdentity(t, { jwks })).toBeNull()
    expect(logged()).toEqual([
      expect.stringMatching(/^\[identity\] token refused: aud /),
      expect.stringMatching(/^\[identity\] token refused: iss /),
      expect.stringMatching(/^\[identity\] token refused: expired/),
    ])
    for (const line of logged()) for (const t of tokens) expect(line).not.toContain(t)
  })

  it('the portal\'s keys could not be fetched: says so, with the address', async () => {
    const unreachable: JWTVerifyGetKey = async () => { throw new TypeError('fetch failed') }
    expect(await verifyIdentity(await sign(), { jwks: unreachable })).toBeNull()
    expect(logged()).toEqual([expect.stringContaining(`could not get the portal's keys from ${PORTAL}/.well-known/365-jwks.json`)])
  })

  it('a key set that times out or answers with an error status: says the keys could not be fetched', async () => {
    const timeout: JWTVerifyGetKey = async () => { throw new errors.JWKSTimeout() }
    const badStatus: JWTVerifyGetKey = async () => { throw new errors.JOSEError('Expected 200 OK from the JSON Web Key Set HTTP response') }
    for (const jwks of [timeout, badStatus]) expect(await verifyIdentity(await sign(), { jwks })).toBeNull()
    expect(logged()).toEqual([expect.stringContaining("could not get the portal's keys"), expect.stringContaining("could not get the portal's keys")])
  })

  it('anything anyone can send (garbage, a forged signature, an over-long header, no token) is refused without a log line', async () => {
    for (const t of ['garbage', 'a.b.c', await sign({ signWith: otherKey }), 'x'.repeat(8193), null]) expect(await verifyIdentity(t, { jwks })).toBeNull()
    expect(warn).not.toHaveBeenCalled()
  })
})
