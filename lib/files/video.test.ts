import { describe, expect, it } from 'vitest'
import { clock, pictureTimes } from './video'

describe('the pictures of a video', () => {
  it('are one a second, in the middle of each, and one at least', () => {
    expect(pictureTimes(4)).toEqual([0.5, 1.5, 2.5, 3.5])
    expect(pictureTimes(0.4)).toEqual([0.2])
  })

  it('are never more than 300: a lesson of an hour has one every twelve seconds, to its end', () => {
    const times = pictureTimes(3600)
    expect(times).toHaveLength(300)
    expect(times[1] - times[0]).toBeCloseTo(12)
    expect(times.at(-1)).toBeCloseTo(3594)
  })

  it('say when they were, as a player shows it', () => {
    expect([0.2, 65.4, 3594].map(clock)).toEqual(['0:00', '1:05', '59:54'])
  })
})
