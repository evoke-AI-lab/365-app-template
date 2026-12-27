import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const { getUser } = vi.hoisted(() => ({ getUser: vi.fn() }))
vi.mock('@/lib/user', () => ({ getUser }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh() {} }) }))

import RootLayout, { generateMetadata } from '@/app/layout'
import { Notice, Shell } from '@/components/Shell'
import type { AppUser } from '@/lib/user'
import { TEMPLATE_REPO_URL, getSlug, manifest } from '@/lib/config'

// The layout and its guard. The demo page has its own tests in app/page.test.ts: delete that file with the demo.

const user: AppUser = { id: 'u1', name: 'Chan Tai Man', userType: 'school', schools: [], locale: 'en', token: 'identity-token' }
const child = createElement('p', { id: 'page-content' }, 'secret page content')

/** Every element in a tree, without rendering any component. */
function elements(node: ReactNode): ReactElement[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (!isValidElement(node)) return []
  return [node, ...elements((node.props as { children?: ReactNode }).children)]
}
const types = (node: ReactNode) => elements(node).map((e) => e.type)

/** Render a tree whose only components are plain synchronous ones (as the no-user tree is). */
function html(node: ReactNode): string {
  return renderToStaticMarkup(node as ReactElement)
}

beforeEach(() => {
  getUser.mockReset()
  vi.stubEnv('BRAND_NAME', '') // the default name, whatever the shell running the tests has set
})
afterEach(() => vi.unstubAllEnvs())

describe.each([
  ['portal mode, no valid identity', () => vi.stubEnv('PORTAL_URL', 'http://localhost:3650'), ['請由 365 進入', 'Please open this app from 365', `<a href="http://localhost:3650/${getSlug()}">前往 365 打開這個 App</a>`, `<a href="http://localhost:3650/${getSlug()}">Open this app from 365</a>`]],
  ['misconfigured (portal build, no PORTAL_URL)', () => { vi.stubEnv('NEXT_PUBLIC_BASE_PATH', `/${getSlug()}`); vi.stubEnv('PORTAL_URL', '') }, ['這個 App 尚未完成設定', 'This app is not set up yet']],
])('%s', (_, setMode, expected) => {
  beforeEach(() => {
    setMode()
    getUser.mockResolvedValue(null)
  })

  it('the layout shows only the notice, not the shell or the page', async () => {
    const tree = await RootLayout({ children: child })
    expect(types(tree)).toContain(Notice)
    expect(types(tree)).not.toContain(Shell)
    const out = html(tree)
    for (const text of expected) expect(out).toContain(text)
    expect(out).not.toContain('secret page content')
  })
})

describe('with a user', () => {
  it('the layout wraps the page in the shell', async () => {
    vi.stubEnv('PORTAL_URL', 'http://localhost:3650')
    getUser.mockResolvedValue(user)
    const layout = await RootLayout({ children: child })
    expect(types(layout)).toContain(Shell)
    expect(types(layout)).not.toContain(Notice)
    expect(elements(layout)).toContain(child)
  })
})

describe('the shell', () => {
  const { repoUrl, usesAi } = manifest
  beforeEach(() => { Object.assign(manifest, { repoUrl: 'https://github.com/example-owner/example-app', usesAi: true }) })
  afterEach(() => { Object.assign(manifest, { repoUrl, usesAi }) })

  it('opens the source link in a new tab, without giving GitHub this page, and says so to screen readers', async () => {
    vi.stubEnv('PORTAL_URL', '') // standalone: no balance to fetch
    const out = html(await Shell({ user: { ...user, locale: 'zh-HK' }, children: child }))
    expect(out).toMatch(/<a href="[^"]+" target="_blank" rel="noopener noreferrer">在 GitHub 查看原始碼<span class="sr-only">（在新分頁開啟）<\/span><\/a>/)
    const en = html(await Shell({ user, children: child }))
    expect(en).toContain('View the source on GitHub<span class="sr-only"> (opens in a new tab)</span></a>')
    expect(en).toContain('href="https://github.com/example-owner/example-app"')
  })

  it('shows no credit in an app that uses no AI, and asks the portal for nothing: such an app can do without a server', async () => {
    vi.stubEnv('PORTAL_URL', 'http://localhost:3650')
    manifest.usesAi = false
    const fetch = vi.fn(async () => Response.json({ used_percent: 8, resets_at: null }))
    vi.stubGlobal('fetch', fetch)
    try {
      const out = html(await Shell({ user, children: child }))
      expect(out).not.toContain('bar-credit')
      expect(out).toContain('Chan Tai Man')
      expect(fetch).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('under the portal, shows the AI credit left as a percentage, linked to the credit page', async () => {
    vi.stubEnv('PORTAL_URL', 'http://localhost:3650')
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ used_percent: 8, resets_at: null })))
    try {
      for (const [locale, text] of [['zh-HK', 'AI 額度 剩 92%'], ['en', 'AI credit 92% left']] as const) {
        const out = html(await Shell({ user: { ...user, locale }, children: child }))
        expect(out).toContain(`<a href="http://localhost:3650/credit" class="bar-credit">${text}</a>`)
      }
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('standalone, shows no source link while 365.json still has the address of the template', async () => {
    vi.stubEnv('PORTAL_URL', '')
    manifest.repoUrl = TEMPLATE_REPO_URL
    const out = html(await Shell({ user, children: child }))
    expect(out).toContain('secret page content')
    expect(out).not.toContain('<a ')
    expect(out).not.toContain('<footer')
  })
})

describe('the browser tab title', () => {
  it('is the app\'s own name in the user\'s language, then the brand, so several open apps can be told apart', async () => {
    vi.stubEnv('PORTAL_URL', 'http://localhost:3650')
    getUser.mockResolvedValue(user) // English
    expect((await generateMetadata()).title).toBe(`${manifest.name.en} – 365`)
    getUser.mockResolvedValue({ ...user, locale: 'zh-HK' })
    expect((await generateMetadata()).title).toBe(`${manifest.name['zh-HK']} – 365`)
    getUser.mockResolvedValue(null) // the notice: Chinese first, as the page is
    expect((await generateMetadata()).title).toBe(`${manifest.name['zh-HK']} – 365`)
  })

  it('standalone, is the app\'s own name alone, or with BRAND_NAME when that is set', async () => {
    vi.stubEnv('PORTAL_URL', '')
    getUser.mockResolvedValue(user)
    expect((await generateMetadata()).title).toBe(manifest.name.en)
    vi.stubEnv('BRAND_NAME', 'Example School')
    expect((await generateMetadata()).title).toBe(`${manifest.name.en} – Example School`)
  })
})
