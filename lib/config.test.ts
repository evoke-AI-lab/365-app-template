import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TEMPLATE_REPO_URL, getBrandName, getMode, getPortalUrl, getRepoUrl, getSlug, manifest } from '@/lib/config'

const BASE = `/${manifest.slug}` // the base path a portal build gets from 365.json

afterEach(() => vi.unstubAllEnvs())

describe('getMode', () => {
  it('is standalone without PORTAL_URL and portal mode with it', () => {
    expect(getMode({})).toBe('standalone')
    expect(getMode({ PORTAL_URL: 'http://localhost:3650' })).toBe('portal')
  })

  it('treats an empty or blank PORTAL_URL as unset', () => {
    expect(getMode({ PORTAL_URL: '' })).toBe('standalone')
    expect(getMode({ PORTAL_URL: '  ' })).toBe('standalone')
  })

  it('reads the environment when called, not when the module loads', () => {
    vi.stubEnv('PORTAL_URL', '') // whatever the shell running the tests has set
    vi.stubEnv('NEXT_PUBLIC_BASE_PATH', '')
    expect(getMode()).toBe('standalone')
    vi.stubEnv('PORTAL_URL', 'http://localhost:3650')
    expect(getMode()).toBe('portal')
    vi.stubEnv('PORTAL_URL', '')
    expect(getMode()).toBe('standalone')
  })
})

describe('getMode: a build made for the portal', () => {
  it('is misconfigured, never standalone, when PORTAL_URL is missing, blank or not an http(s) URL', () => {
    expect(getMode({}, BASE)).toBe('misconfigured')
    expect(getMode({ PORTAL_URL: '' }, BASE)).toBe('misconfigured')
    expect(getMode({ PORTAL_URL: '   ' }, BASE)).toBe('misconfigured')
    expect(getMode({ PORTAL_URL: 'not a url' }, BASE)).toBe('misconfigured')
    expect(getMode({ PORTAL_URL: 'javascript:alert(1)' }, BASE)).toBe('misconfigured')
  })

  it('is portal when PORTAL_URL is a URL', () => {
    expect(getMode({ PORTAL_URL: 'http://localhost:3650' }, BASE)).toBe('portal')
  })

  it('an invalid PORTAL_URL is misconfigured even for a build without a base path', () => {
    expect(getMode({ PORTAL_URL: 'not a url' }, '')).toBe('misconfigured')
  })

  it('takes the build base path from NEXT_PUBLIC_BASE_PATH by default, at call time', () => {
    vi.stubEnv('PORTAL_URL', '')
    vi.stubEnv('NEXT_PUBLIC_BASE_PATH', '')
    expect(getMode()).toBe('standalone')
    vi.stubEnv('NEXT_PUBLIC_BASE_PATH', BASE)
    expect(getMode()).toBe('misconfigured')
    vi.stubEnv('PORTAL_URL', 'http://localhost:3650')
    expect(getMode()).toBe('portal')
  })
})

describe('getBrandName', () => {
  const PORTAL_URL = 'http://localhost:3650'

  it('defaults to 365 under the portal and uses BRAND_NAME when set', () => {
    expect(getBrandName({ PORTAL_URL })).toBe('365')
    expect(getBrandName({ PORTAL_URL, BRAND_NAME: '  ' })).toBe('365')
    expect(getBrandName({ PORTAL_URL, BRAND_NAME: 'StarlingMind' })).toBe('StarlingMind')
  })

  it('has no default standalone: a copy shows no name but its own', () => {
    expect(getBrandName({})).toBe('')
    expect(getBrandName({ BRAND_NAME: '  ' })).toBe('')
    expect(getBrandName({ BRAND_NAME: 'Example School' })).toBe('Example School')
  })
})

describe('getRepoUrl', () => {
  const own = 'https://github.com/example-owner/example-app'

  it('is the repoUrl of 365.json', () => {
    expect(getRepoUrl({}, own)).toBe(own)
    expect(getRepoUrl({ PORTAL_URL: 'http://localhost:3650' }, own)).toBe(own)
  })

  it('is null standalone while 365.json still has the address of the template, so a copy never links to it', () => {
    for (const url of [TEMPLATE_REPO_URL, `${TEMPLATE_REPO_URL}/`, `${TEMPLATE_REPO_URL}.git`, TEMPLATE_REPO_URL.toLowerCase()]) {
      expect(getRepoUrl({}, url), url).toBeNull()
    }
    expect(getRepoUrl({}, `${TEMPLATE_REPO_URL}-2`)).toBe(`${TEMPLATE_REPO_URL}-2`)
  })

  it('still knows the address of the template after a copy has replaced that address everywhere', () => {
    const source = readFileSync(new URL('./config.ts', import.meta.url), 'utf8').toLowerCase()
    const [owner, repo] = TEMPLATE_REPO_URL.toLowerCase().split('/').slice(-2)
    expect(owner && repo).toBeTruthy()
    for (const text of [owner, repo]) expect(source).not.toContain(text)
  })

  it('is kept under the portal, where the template itself runs as the demo app', () => {
    expect(getRepoUrl({ PORTAL_URL: 'http://localhost:3650' }, TEMPLATE_REPO_URL)).toBe(TEMPLATE_REPO_URL)
  })
})

describe('getPortalUrl and getSlug', () => {
  it('returns the portal URL without a trailing slash, or null when unset', () => {
    expect(getPortalUrl({})).toBeNull()
    expect(getPortalUrl({ PORTAL_URL: 'http://localhost:3650/' })).toBe('http://localhost:3650')
    expect(getPortalUrl({ PORTAL_URL: 'https://365.example.com' })).toBe('https://365.example.com')
  })

  it('takes the slug from 365.json', () => {
    const file = JSON.parse(readFileSync(new URL('../365.json', import.meta.url), 'utf8')) as { slug: string }
    expect(getSlug()).toBe(file.slug)
    expect(getSlug()).toBe(manifest.slug)
  })
})
