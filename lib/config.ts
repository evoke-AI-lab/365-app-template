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

/** The portal's page about the user's AI credit: what is left, where it went and when it starts again. Null standalone. */
export const getCreditUrl = (env: Env = process.env): string | null => (getMode(env) === 'portal' ? `${getPortalUrl(env)}/credit` : null)

/**
 * The product name shown to people: BRAND_NAME, or the portal's name when the app was made for the portal. Empty
 * standalone without BRAND_NAME: a copy carries no name but its own. The only place the default is written.
 */
export function getBrandName(env: Env = process.env): string {
  return env.BRAND_NAME?.trim() || (getMode(env) === 'standalone' ? '' : '365')
}

/**
 * The `repoUrl` this template has in its own 365.json, and so has every new copy. Do not change this line in a copy: it
 * is how a `repoUrl` that nobody has changed yet is recognised. It is in pieces on purpose, so that replacing the
 * template's address everywhere in a copy does not find it: otherwise the copy's own address would count as unchanged,
 * and its link would be gone. If the template itself moves, change both.
 */
export const TEMPLATE_REPO_URL = 'https://github.com/' + 'evoke' + '-AI-lab/' + '365' + '-app-template'

/**
 * Where the app's source is (`repoUrl` in 365.json), for the links to it. Null standalone while that is still the
 * template's address, so a copy shows no link rather than one to somebody else's repository. Kept under the portal,
 * where the template itself runs as the demo app.
 */
export function getRepoUrl(env: Env = process.env, repoUrl: string = manifest.repoUrl): string | null {
  const isTemplate = repoUrl.toLowerCase().replace(/(\.git)?\/?$/, '') === TEMPLATE_REPO_URL.toLowerCase()
  return isTemplate && getMode(env) === 'standalone' ? null : repoUrl
}
