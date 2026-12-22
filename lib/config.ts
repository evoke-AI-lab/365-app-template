import manifestJson from '../365.json'

export const manifest = manifestJson

/**
 * - portal: PORTAL_URL is set. Every request needs the portal's identity token.
 * - standalone: no PORTAL_URL and the build was not made for the portal. No login, a fixed local user.
 * - misconfigured: the build was made for the portal (it has a base path) but PORTAL_URL is missing or not a URL now.
 *   The app refuses everything (its /api/health answers 503) and has no user; it never falls back to standalone.
 */
export type Mode = 'portal' | 'standalone' | 'misconfigured'

type Env = Record<string, string | undefined>

/**
 * The one place that decides the mode. Only the environment and the build decide: no request header or cookie can
 * switch modes. Read at call time, so tests (and a restarted server) can change it. `builtBasePath` is the base path
 * fixed when the app was built; it is non-empty only for a build made with PORTAL_URL set. (The literal
 * `process.env.NEXT_PUBLIC_BASE_PATH` is replaced by the build, so it must be written out here.)
 */
export function getMode(env: Env = process.env, builtBasePath: string = process.env.NEXT_PUBLIC_BASE_PATH ?? ''): Mode {
  const url = env.PORTAL_URL?.trim()
  if (!url) return builtBasePath ? 'misconfigured' : 'standalone'
  return isHttpUrl(url) ? 'portal' : 'misconfigured'
}

function isHttpUrl(s: string): boolean {
  try {
    const { protocol } = new URL(s)
    return protocol === 'http:' || protocol === 'https:'
  } catch {
    return false
  }
}

export function getSlug(): string {
  return manifest.slug
}

/** The portal's URL without a trailing slash (the form the portal signs as `iss`), or null when PORTAL_URL is unset. */
export function getPortalUrl(env: Env = process.env): string | null {
  const url = env.PORTAL_URL?.trim()
  return url ? url.replace(/\/+$/, '') : null
}

/** The product name shown to people. The only place its default is written. */
export function getBrandName(env: Env = process.env): string {
  return env.BRAND_NAME?.trim() || '365'
}
