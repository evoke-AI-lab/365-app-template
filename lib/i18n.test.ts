import { describe, expect, it } from 'vitest'
import { formatUsd, localeFrom, t } from '@/lib/i18n'

describe('t', () => {
  it('answers in the requested language and fills in values', () => {
    expect(t('zh-HK', 'creditExhausted')).toBe('免費額度已用完')
    expect(t('en', 'creditExhausted')).toBe('Your free AI credit is used up')
    expect(t('zh-HK', 'back', { brand: 'StarlingMind' })).toBe('返回 StarlingMind')
  })
})

describe('localeFrom', () => {
  it('is the first language in Accept-Language that the app knows', () => {
    expect(localeFrom('en-GB,en;q=0.9')).toBe('en')
    expect(localeFrom('EN')).toBe('en')
    expect(localeFrom('zh-HK,zh;q=0.9,en;q=0.8')).toBe('zh-HK')
    expect(localeFrom('zh-CN')).toBe('zh-HK')
    expect(localeFrom('ja, en;q=0.8, zh;q=0.7')).toBe('en')
    expect(localeFrom('ja,zh-TW;q=0.9,en;q=0.8')).toBe('zh-HK')
  })

  it('counts Cantonese (yue) as Chinese', () => {
    for (const first of ['yue', 'yue-HK', 'yue-Hant-HK', 'YUE-hk']) expect(localeFrom(`${first},en;q=0.8`), first).toBe('zh-HK')
    expect(localeFrom('en,yue;q=0.8')).toBe('en')
  })

  it('is Chinese when the header is missing or names neither language', () => {
    for (const none of [null, '', '*', 'fr-FR,fr;q=0.9', 'enm,zha']) expect(localeFrom(none), String(none)).toBe('zh-HK')
  })
})

describe('formatUsd', () => {
  it('shows integer micro-USD as dollars with two decimals, rounded down', () => {
    expect(formatUsd(4_990_000)).toBe('US$4.99')
    expect(formatUsd(4_999_999)).toBe('US$4.99')
    expect(formatUsd(5_000_000)).toBe('US$5.00')
    expect(formatUsd(10_000)).toBe('US$0.01')
    expect(formatUsd(9_999)).toBe('US$0.00')
    expect(formatUsd(0)).toBe('US$0.00')
    expect(formatUsd(-250_000)).toBe('US$0.00')
    expect(formatUsd(Number.MAX_SAFE_INTEGER)).toBe('US$9007199254.74')
  })
})
