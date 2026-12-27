import { readFileSync } from 'node:fs'
import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Tests for the demo page (app/page.tsx and app/DemoForm.tsx). When you replace the demo with your own app, delete
// this file with it; the layout and guard tests are in app/layout.test.ts.

vi.mock('server-only', () => ({}))
const { getUser } = vi.hoisted(() => ({ getUser: vi.fn() }))
vi.mock('@/lib/user', () => ({ getUser }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh() {} }) }))

import Home from '@/app/page'
import { DemoForm, ErrorNotice } from '@/app/DemoForm'
import { Notice } from '@/components/Shell'
import { TEMPLATE_REPO_URL, getSlug, manifest } from '@/lib/config'

const user = { id: 'u1', name: 'Chan Tai Man', userType: 'school', schools: [], locale: 'en', token: 'identity-token' }

/** Every element in a tree, without rendering any component. */
function elements(node: ReactNode): ReactElement[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (!isValidElement(node)) return []
  return [node, ...elements((node.props as { children?: ReactNode }).children)]
}
const types = (node: ReactNode) => elements(node).map((e) => e.type)

beforeEach(() => {
  getUser.mockReset()
  vi.stubEnv('BRAND_NAME', '')
})
afterEach(() => vi.unstubAllEnvs())

describe.each([
  ['portal mode, no valid identity', () => vi.stubEnv('PORTAL_URL', 'http://localhost:3650'), ['請由 365 進入', 'Please open this app from 365']],
  ['misconfigured (portal build, no PORTAL_URL)', () => { vi.stubEnv('NEXT_PUBLIC_BASE_PATH', `/${getSlug()}`); vi.stubEnv('PORTAL_URL', '') }, ['這個 App 尚未完成設定', 'This app is not set up yet']],
])('%s', (_, setMode, expected) => {
  it('the page itself shows the notice and not the demo form', async () => {
    setMode()
    getUser.mockResolvedValue(null)
    const tree = await Home()
    expect(types(tree)).toContain(Notice)
    expect(types(tree)).not.toContain(DemoForm)
    const out = renderToStaticMarkup(tree as ReactElement)
    for (const text of expected) expect(out).toContain(text)
    expect(out).not.toContain('<form')
  })
})

describe('with a user', () => {
  it('the page shows the demo form, and passes it the locale and repo URL but never the token', async () => {
    vi.stubEnv('PORTAL_URL', 'http://localhost:3650')
    getUser.mockResolvedValue(user)
    const page = await Home()
    expect(types(page)).toContain(DemoForm)
    expect(types(page)).not.toContain(Notice)
    const form = elements(page).find((e) => e.type === DemoForm)!
    expect(Object.keys(form.props as object).sort()).toEqual(['locale', 'repoUrl'])
    expect(JSON.stringify(form.props)).not.toContain('identity-token')
  })

  it('standalone, gives the form no repo URL while 365.json still has the address of the template', async () => {
    vi.stubEnv('PORTAL_URL', '')
    getUser.mockResolvedValue(user)
    const { repoUrl } = manifest
    manifest.repoUrl = TEMPLATE_REPO_URL
    try {
      const form = elements(await Home()).find((e) => e.type === DemoForm)!
      expect(form.props).toMatchObject({ repoUrl: null })
    } finally {
      manifest.repoUrl = repoUrl
    }
  })
})

describe('the demo form', () => {
  it('keeps nothing in browser storage: on a shared computer the next person would see it', () => {
    const source = readFileSync(new URL('./DemoForm.tsx', import.meta.url), 'utf8')
    expect(source).not.toMatch(/localStorage|sessionStorage|storageKey|document\.cookie/)
  })
})

describe('the demo form\'s error message', () => {
  const repoUrl = 'https://github.com/example-owner/example-app'
  const show = (code: string, locale: 'zh-HK' | 'en') => renderToStaticMarkup(ErrorNotice({ code, locale, repoUrl }))

  it('AI paused: says why, when it comes back, and offers the copy-it link (both languages)', () => {
    const zh = show('ai_paused', 'zh-HK')
    expect(zh).toContain('AI 暫時停用')
    expect(zh).toContain('本網站這個月的免費 AI 預算已經用完，下個月會恢復。')
    expect(zh).toContain(`<a href="${repoUrl}" target="_blank" rel="noopener noreferrer">你可以在 GitHub 複製這個 App`)
    const en = show('ai_paused', 'en')
    expect(en).toContain('AI is paused for now')
    expect(en).toContain('This site&#x27;s free AI budget for this month is used up; it comes back next month.')
    expect(en).toContain('You can copy this app from GitHub')
  })

  it('credit used up: the copy-it link, no word about next month', () => {
    const en = show('credit_exhausted', 'en')
    expect(en).toContain('Your free AI credit is used up')
    expect(en).toContain(`href="${repoUrl}"`)
    expect(en).not.toContain('next month')
  })

  it.each([
    ['usage_unavailable', '用量服務暫時未能使用，請稍後再試。', 'The usage service is not available at the moment. Please try again shortly.'],
    ['account_inactive', '這個帳戶已停用。', 'This account is not active.'],
    ['ai_not_configured', '這裏尚未開通 AI。', 'AI is not switched on here yet.'],
    ['app_without_ai', '這裏尚未開通 AI。', 'AI is not switched on here yet.'],
  ])('%s: its own text in both languages, no copy-it link', (code, zh, en) => {
    expect(show(code, 'zh-HK')).toContain(`<strong>${zh}</strong>`)
    expect(show(code, 'en')).toContain(`<strong>${en}</strong>`)
    for (const locale of ['zh-HK', 'en'] as const) expect(show(code, locale)).not.toContain('<a ')
  })

  it('without a repo URL: the text, no link', () => {
    const en = renderToStaticMarkup(ErrorNotice({ code: 'credit_exhausted', locale: 'en', repoUrl: null }))
    expect(en).toContain('Your free AI credit is used up')
    expect(en).not.toContain('<a ')
  })

  it('other errors: only their own text, no link', () => {
    expect(show('rate_limited', 'en')).not.toContain('<a ')
    expect(show('something-unknown', 'en')).toContain('Something went wrong. Please try again.')
  })
})
