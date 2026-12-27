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
import { DemoForm } from '@/app/DemoForm'
import { Notice } from '@/components/Shell'
import { getSlug } from '@/lib/config'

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
  it('the page shows the demo form, and passes it the locale and nothing else of the user', async () => {
    vi.stubEnv('PORTAL_URL', 'http://localhost:3650')
    getUser.mockResolvedValue(user)
    const page = await Home()
    expect(types(page)).toContain(DemoForm)
    expect(types(page)).not.toContain(Notice)
    const form = elements(page).find((e) => e.type === DemoForm)!
    expect(Object.keys(form.props as object).sort()).toEqual(['locale'])
  })
})

describe('the demo form', () => {
  it('keeps nothing in browser storage: on a shared computer the next person would see it', () => {
    const source = readFileSync(new URL('./DemoForm.tsx', import.meta.url), 'utf8')
    expect(source).not.toMatch(/localStorage|sessionStorage|storageKey|document\.cookie/)
  })
})
