import { afterEach, describe, expect, it, vi } from 'vitest'

// next.config.ts reads PORTAL_URL when it is loaded, at build time.
const load = async () => {
  vi.resetModules()
  return (await import('./next.config')).default
}
afterEach(() => vi.unstubAllEnvs())

describe('next.config.ts', () => {
  it('builds for the portal under /<slug> with a usable PORTAL_URL, and standalone without one', async () => {
    vi.stubEnv('PORTAL_URL', 'http://localhost:3650')
    expect(await load()).toMatchObject({ basePath: expect.stringMatching(/^\/[a-z0-9-]+$/) })
    vi.stubEnv('PORTAL_URL', '')
    expect((await load()).basePath).toBeUndefined()
  })

  it('tells the browser where the credit page and the source are, and nothing that there is not', async () => {
    vi.stubEnv('PORTAL_URL', 'http://localhost:3650')
    const { repoUrl } = await import('./365.json')
    expect((await load()).env).toMatchObject({ NEXT_PUBLIC_CREDIT_URL: 'http://localhost:3650/credit', NEXT_PUBLIC_REPO_URL: repoUrl })
    vi.stubEnv('PORTAL_URL', '')
    expect((await load()).env).toMatchObject({ NEXT_PUBLIC_CREDIT_URL: '' })
  })

  it('stops the build with a clear message when PORTAL_URL is not an http(s) address', async () => {
    for (const bad of ['localhost:3650', 'not a url', 'ftp://portal.example.org']) {
      vi.stubEnv('PORTAL_URL', bad)
      await expect(load(), bad).rejects.toThrow(`PORTAL_URL must be an http:// or https:// address such as https://portal.example.org (got "${bad}")`)
    }
  })
})
