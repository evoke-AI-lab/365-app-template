import { createRemoteJWKSet, errors, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose'
import { getPortalUrl, getSlug } from '@/lib/config'
import type { AppUser } from '@/lib/user'

const ROLES = ['ADMIN', 'TEACHER', 'STUDENT']
const MAX_TOKEN_LENGTH = 8192

// One key set per portal URL; jose caches the fetched keys and re-fetches when it meets an unknown `kid`.
const keySets = new Map<string, JWTVerifyGetKey>()
function remoteKeys(portalUrl: string): JWTVerifyGetKey {
  let keys = keySets.get(portalUrl)
  if (!keys) keySets.set(portalUrl, (keys = createRemoteJWKSet(new URL(portalUrl + '/.well-known/365-jwks.json'))))
  return keys
}

const LIFETIME_SECONDS = 300
// The portal's clock and this server's may be a little apart. jose applies this to every time check: a token is
// accepted for its 5 minutes plus up to 30 seconds (up to 330 s after it was issued, up to 30 s past its `exp`, and up
// to 30 s "in the future").
const CLOCK_TOLERANCE_SECONDS = 30

/**
 * Check the portal's identity token (ES256 only, this portal as issuer, this app's slug as audience) and return the user.
 * It is accepted for 5 minutes plus up to 30 seconds of clock difference (see CLOCK_TOLERANCE_SECONDS). Any failure,
 * including an unreachable portal, returns null: it never throws and never falls back. `opts.jwks` replaces the
 * portal's keys, for tests.
 *
 * Why a token was refused is logged (never the token) only when outsiders cannot cause it and it helps whoever runs the
 * app: the portal's keys could not be fetched, or a token correctly signed by the portal is for another app or issuer
 * (a PORTAL_URL that differs from the portal's own) or has expired. Anything anyone can send (garbage, a bad signature,
 * an over-long header) is refused without a log line.
 */
export async function verifyIdentity(token: string | null, opts: { jwks?: JWTVerifyGetKey } = {}): Promise<AppUser | null> {
  const portalUrl = getPortalUrl()
  if (!portalUrl || !token) return null
  if (token.length > MAX_TOKEN_LENGTH) return null // anyone can send a long header, so this is not logged
  try {
    const { payload } = await jwtVerify(token, opts.jwks ?? remoteKeys(portalUrl), {
      algorithms: ['ES256'],
      issuer: portalUrl,
      audience: getSlug(),
      requiredClaims: ['exp', 'iat', 'sub'],
      maxTokenAge: LIFETIME_SECONDS,
      clockTolerance: CLOCK_TOLERANCE_SECONDS,
    })
    return toUser(payload, token)
  } catch (e) {
    if (e instanceof errors.JWTExpired) return refused('expired')
    if (e instanceof errors.JWTClaimValidationFailed) return refused(`${e.claim} (${e.reason})`)
    // A failed fetch of the key set: a network error, a timeout, a bad answer (jose's generic error) or no key set.
    const keysFailed = !(e instanceof errors.JOSEError) || e instanceof errors.JWKSTimeout || e instanceof errors.JWKSInvalid || e.code === 'ERR_JOSE_GENERIC'
    if (keysFailed) return refused(`could not get the portal's keys from ${portalUrl}/.well-known/365-jwks.json`)
    return null
  }
}

function refused(reason: string): null {
  console.warn(`[identity] token refused: ${reason}`)
  return null
}

// Copy only the claims the app uses (so nothing else, such as an email, can leak through) and check their shapes.
function toUser(p: JWTPayload, token: string): AppUser | null {
  if (typeof p.sub !== 'string' || !p.sub || typeof p.name !== 'string') return null
  if (p.user_type !== 'school' && p.user_type !== 'personal') return null
  const schools = (Array.isArray(p.schools) ? p.schools : []).flatMap((s: unknown) => {
    const { id, name, role } = (s ?? {}) as Record<string, unknown>
    return typeof id === 'string' && typeof name === 'string' && typeof role === 'string' && ROLES.includes(role)
      ? [{ id, name, role: role as AppUser['schools'][number]['role'] }]
      : []
  })
  return { id: p.sub, name: p.name, userType: p.user_type, schools, locale: p.locale === 'en' ? 'en' : 'zh-HK', token }
}
