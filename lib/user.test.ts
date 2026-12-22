import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const { headerGet, headersMock, verifyIdentity } = vi.hoisted(() => {
  const headerGet = vi.fn()
  return { headerGet, headersMock: vi.fn(async () => ({ get: headerGet })), verifyIdentity: vi.fn() }
})
vi.mock('next/headers', () => ({ headers: headersMock }))
vi.mock('@/lib/identity', () => ({ verifyIdentity }))

import { getUser } from '@/lib/user'

beforeEach(() => vi.clearAllMocks())
afterEach(() => vi.unstubAllEnvs())

describe('getUser', () => {
  it('portal mode: returns the user for a valid header and null when it is missing', async () => {
    vi.stubEnv('PORTAL_URL', 'http://localhost:3650')
    const user = { id: 'user-1', name: 'Chan Tai Man', userType: 'school', schools: [], locale: 'en', token: 'tok' }
    verifyIdentity.mockImplementation(async (t: string | null) => (t === 'tok' ? user : null))

    headerGet.mockReturnValue('tok')
    expect(await getUser()).toEqual(user)
    expect(headerGet.mock.calls).toEqual([['x-365-identity']]) // the token decides the language, not the browser

    headerGet.mockReturnValue(null)
    expect(await getUser()).toBeNull()
  })

  it('portal mode: a failed verification is no user, never the local user', async () => {
    vi.stubEnv('PORTAL_URL', 'http://localhost:3650')
    verifyIdentity.mockResolvedValue(null)
    headerGet.mockReturnValue('forged')
    expect(await getUser()).toBeNull()
  })

  it('misconfigured (portal build, no PORTAL_URL): returns null, never the local user, and reads no header', async () => {
    vi.stubEnv('NEXT_PUBLIC_BASE_PATH', '/my-app') // any base path: a build made for the portal
    vi.stubEnv('PORTAL_URL', '')
    headerGet.mockReturnValue('tok')
    expect(await getUser()).toBeNull()
    expect(headersMock).not.toHaveBeenCalled()
    expect(verifyIdentity).not.toHaveBeenCalled()
  })

  it('standalone mode: returns the fixed local user, in the language of the browser, and looks at no identity', async () => {
    vi.stubEnv('PORTAL_URL', '')
    const local = { id: 'local', name: 'Local user', userType: 'local', schools: [], token: null }
    headerGet.mockImplementation((name: string) => (name === 'accept-language' ? 'en-GB,en;q=0.9' : 'tok'))
    expect(await getUser()).toEqual({ ...local, locale: 'en' })
    headerGet.mockReturnValue(null)
    expect(await getUser()).toEqual({ ...local, locale: 'zh-HK' })
    expect(headerGet.mock.calls).toEqual([['accept-language'], ['accept-language']])
    expect(verifyIdentity).not.toHaveBeenCalled()
  })
})
