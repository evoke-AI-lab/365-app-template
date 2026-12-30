import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AiNotice } from '@/components/AiNotice'

const repoUrl = 'https://github.com/example-owner/example-app'
const creditUrl = 'http://localhost:3650/credit'
const show = (code: string, locale: 'zh-HK' | 'en') => renderToStaticMarkup(AiNotice({ code, locale }))

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_CREDIT_URL', creditUrl)
  vi.stubEnv('NEXT_PUBLIC_REPO_URL', repoUrl)
})
afterEach(() => vi.unstubAllEnvs())

describe('why the AI did not answer', () => {
  it('AI paused: says why, when it comes back, and offers the copy-it link (both languages)', () => {
    const zh = show('ai_paused', 'zh-HK')
    expect(zh).toContain('AI 暫時停用')
    expect(zh).toContain('本網站這個月的 AI 預算已經用完，下個月會恢復。')
    expect(zh).toContain(`<a href="${repoUrl}" target="_blank" rel="noopener noreferrer">你可以在 GitHub 複製這個 App`)
    const en = show('ai_paused', 'en')
    expect(en).toContain('AI is paused for now')
    expect(en).toContain('This site&#x27;s AI budget for this month is used up; it comes back next month.')
    expect(en).toContain('You can copy this app from GitHub')
    expect(en).not.toContain(creditUrl) // the user's own credit is not the reason
  })

  it('no credit, used up or never given: leads to the credit page, which says which, and offers the copy-it link', () => {
    expect(show('credit_exhausted', 'zh-HK')).toContain(`<strong>你現在沒有可用的 AI 額度</strong><a href="${creditUrl}">查看你的額度和原因</a>`)
    const en = show('credit_exhausted', 'en')
    expect(en).toContain(`<strong>You have no AI credit to use at the moment</strong><a href="${creditUrl}">See your credit, and why</a>`)
    expect(en).toContain(`href="${repoUrl}"`)
    expect(en).not.toContain('next month')
  })

  it.each([
    ['usage_unavailable', '用量服務暫時未能使用，請稍後再試。', 'The usage service is not available at the moment. Please try again shortly.'],
    ['account_inactive', '這個帳戶已停用。', 'This account is not active.'],
    ['ai_not_configured', '這裏尚未開通 AI。', 'AI is not switched on here yet.'],
    ['app_without_ai', '這裏尚未開通 AI。', 'AI is not switched on here yet.'],
    ['answer_unusable', 'AI 的回應不完整或不合用，請再試一次。', 'The AI&#x27;s answer was incomplete or could not be used. Please try again.'],
    ['request_too_large', '請檢查你輸入的內容：可能沒有填寫，或者太長。', 'Please check what you entered: something is missing or too long.'],
    ['rate_limited', '太頻密，請稍後再試', 'Too many requests. Please try again shortly.'],
    ['files_unreadable', '所選的檔案全部未能讀取，所以沒有問 AI。原因寫在每個檔案旁邊。', 'None of the files could be read, so the AI was not asked. The reason is beside each file.'],
    ['something-unknown', '出現問題，請再試一次。', 'Something went wrong. Please try again.'],
  ])('%s: its own text in both languages, and no link', (code, zh, en) => {
    expect(show(code, 'zh-HK')).toContain(`<strong>${zh}</strong>`)
    expect(show(code, 'en')).toContain(`<strong>${en}</strong>`)
    for (const locale of ['zh-HK', 'en'] as const) expect(show(code, locale)).not.toContain('<a ')
  })

  it('built without the two addresses: the text, no link', () => {
    vi.stubEnv('NEXT_PUBLIC_CREDIT_URL', '')
    vi.stubEnv('NEXT_PUBLIC_REPO_URL', '')
    const en = show('credit_exhausted', 'en')
    expect(en).toContain('You have no AI credit to use at the moment')
    expect(en).not.toContain('<a ')
  })
})
