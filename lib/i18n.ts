// Every string the app shows, in both languages. Add a key to both; TypeScript reports one that is missing.

export type Locale = 'zh-HK' | 'en'

const zhHK = {
  back: '返回 {brand}',
  credit: 'AI 額度',
  source: '在 GitHub 查看原始碼',
  newTab: '（在新分頁開啟）',
  promptLabel: '想問 AI 甚麼？',
  send: '傳送',
  stop: '停止',
  answer: '回應',
  creditExhausted: '免費額度已用完',
  copyApp: '你可以在 GitHub 複製這個 App，用自己的 AI 服務（網址、金鑰和模型）執行。',
  aiPaused: 'AI 暫時停用',
  aiPausedWhy: '本網站這個月的免費 AI 預算已經用完，下個月會恢復。',
  rateLimited: '太頻密，請稍後再試',
  reload: '登入已過期，請重新載入頁面。',
  invalidPrompt: '請輸入 1 至 4000 字。',
  error: '出現問題，請再試一次。',
  openFrom: '請由 {brand} 進入',
  openLink: '前往 {brand} 打開這個 App',
  notConfigured: '這個 App 尚未完成設定',
}

export type Key = keyof typeof zhHK

const en: Record<Key, string> = {
  back: 'Back to {brand}',
  credit: 'AI credit',
  source: 'View the source on GitHub',
  newTab: ' (opens in a new tab)',
  promptLabel: 'What would you like to ask the AI?',
  send: 'Send',
  stop: 'Stop',
  answer: 'Answer',
  creditExhausted: 'Your free AI credit is used up',
  copyApp: 'You can copy this app from GitHub and run it with your own AI service (its address, key and model).',
  aiPaused: 'AI is paused for now',
  aiPausedWhy: 'This site\'s free AI budget for this month is used up; it comes back next month.',
  rateLimited: 'Too many requests. Please try again shortly.',
  reload: 'Your session has expired. Please reload the page.',
  invalidPrompt: 'Please type between 1 and 4000 characters.',
  error: 'Something went wrong. Please try again.',
  openFrom: 'Please open this app from {brand}',
  openLink: 'Open this app from {brand}',
  notConfigured: 'This app is not set up yet',
}

const messages: Record<Locale, Record<Key, string>> = { 'zh-HK': zhHK, en }

/**
 * The first language in an Accept-Language header (browsers list them by preference) that the app knows, else Chinese.
 * Cantonese, which has a tag of its own (`yue`), is Chinese here.
 */
export function localeFrom(acceptLanguage: string | null): Locale {
  const known = (acceptLanguage ?? '').split(',').map((s) => /^\s*(zh|yue|en)\s*(?:[-;]|$)/i.exec(s)?.[1].toLowerCase())
  return known.find(Boolean) === 'en' ? 'en' : 'zh-HK'
}

/** The text for `key` in `locale`, with `{name}` placeholders filled from `values`. */
export function t(locale: Locale, key: Key, values: Record<string, string> = {}): string {
  return messages[locale][key].replace(/\{(\w+)\}/g, (m, name: string) => values[name] ?? m)
}

/** Integer micro-USD (US$1 = 1 000 000) as `US$4.99`: rounded down to the cent, in integer arithmetic only. */
export function formatUsd(micro: number): string {
  const m = Math.max(0, micro)
  const cents = (m - (m % 10_000)) / 10_000
  return `US$${(cents - (cents % 100)) / 100}.${String(cents % 100).padStart(2, '0')}`
}
