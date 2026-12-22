import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getBrandName, getMode, getPortalUrl, getSlug, manifest } from '@/lib/config'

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
  it('defaults to 365 and uses BRAND_NAME when set', () => {
    expect(getBrandName({})).toBe('365')
    expect(getBrandName({ BRAND_NAME: '  ' })).toBe('365')
    expect(getBrandName({ BRAND_NAME: 'StarlingMind' })).toBe('StarlingMind')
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
