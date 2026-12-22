import { describe, expect, it } from 'vitest'
import { formatUsd, t } from '@/lib/i18n'

describe('t', () => {
  it('answers in the requested language and fills in values', () => {
    expect(t('zh-HK', 'creditExhausted')).toBe('免費額度已用完')
    expect(t('en', 'creditExhausted')).toBe('Your free AI credit is used up')
    expect(t('zh-HK', 'back', { brand: 'StarlingMind' })).toBe('返回 StarlingMind')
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
