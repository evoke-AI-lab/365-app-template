import { describe, expect, it } from 'vitest'
import { Allowance, mostUnpacked, textAllowance } from './allowance'

describe('an allowance', () => {
  it('is one for everything that is taken from it, and says why there is no more', () => {
    const cells = new Allowance(10)
    for (const some of [4, 6, 0]) cells.take(some)
    expect(() => cells.take(1)).toThrow(expect.objectContaining({ why: 'damaged' }))
    expect(() => textAllowance().take(1e9)).toThrow(expect.objectContaining({ why: 'tooLong' }))
  })

  it('does not take for an amount what is no number', () => {
    expect(() => new Allowance(10).take(NaN)).toThrow(expect.objectContaining({ why: 'damaged' }))
  })

  it('grows with the size of the file for what is unpacked, up to what a browser has room for', () => {
    expect([0, 10_000, 1_000_000, 1_500_000, 500_000_000].map(mostUnpacked)).toEqual([50_000_000, 51_000_000, 150_000_000, 200_000_000, 200_000_000])
  })
})
