import { describe, expect, it } from 'vitest'
import { Allowance, textAllowance } from './allowance'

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
})
