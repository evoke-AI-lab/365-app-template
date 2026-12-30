import { describe, expect, it } from 'vitest'
import { detailFor, pageSize, wholeSize } from './picture-size'

const patches = ({ width, height }: { width: number; height: number }) => Math.ceil(width / 32) * Math.ceil(height / 32)

describe('the size of a picture for the AI', () => {
  it('a photo of a phone keeps every pixel, and is sent as "original"', () => {
    const photo = { width: 4032, height: 3024 }
    expect(wholeSize(photo)).toEqual(photo)
    expect(detailFor(photo)).toBe('original')
  })

  it('a photo with more than OpenAI takes is made just small enough, in the same shape', () => {
    for (const photo of [{ width: 9000, height: 6000 }, { width: 12_000, height: 9_000 }, { width: 6000, height: 9001 }]) {
      const size = wholeSize(photo)
      expect(patches(size)).toBeLessThanOrEqual(30_000)
      expect(patches(size)).toBeGreaterThan(28_500)
      expect(size.width / size.height).toBeCloseTo(photo.width / photo.height, 2)
    }
  })

  it('a page is fitted into what "high" shows whole, and a small picture is never made larger', () => {
    const page = pageSize({ width: 2480, height: 3508 })
    expect(patches(page)).toBeLessThanOrEqual(2500)
    expect(patches(page)).toBeGreaterThan(2350)
    expect(detailFor(page)).toBe('high')
    expect(pageSize({ width: 300, height: 200 })).toEqual({ width: 300, height: 200 })
  })

  it('a long strip is "original", because "high" would make it smaller', () => {
    expect(detailFor({ width: 400, height: 2048 })).toBe('high')
    expect(detailFor({ width: 400, height: 6000 })).toBe('original')
    expect(Math.max(pageSize({ width: 400, height: 6000 }).height)).toBe(2048)
  })
})
